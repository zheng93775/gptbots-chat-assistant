let autoReplyEnabled = false;
let conversationId = null;
let apikey = null;
const domFns = {};
let autoReplyTimer = null;
let isDomHandlerValid = false;
let lastChatHistory = null;
let streamCallback = null; // 用于处理流式响应
const replyTimeMap = {}; // 记录每个会话的回复时间，两次回复的间隔要大于15秒

function getApiKey() {
  return localStorage.getItem(`gptbots_apikey`) || "";
}
function setApiKey(gptbots_apikey) {
  apikey = gptbots_apikey;
  localStorage.setItem(`gptbots_apikey`, gptbots_apikey);
}
function getConversationId() {
  return localStorage.getItem(`gptbots_conversation_id`) || "";
}
function setConversationId(gptbots_conversation_id) {
  conversationId = gptbots_conversation_id;
  localStorage.setItem(`gptbots_conversation_id`, gptbots_conversation_id);
}
function getDomHandler() {
  return localStorage.getItem(`gptbots_dom_handler`) || "{}";
}
function setDomHandler(domHandlerStr) {
  localStorage.setItem(`gptbots_dom_handler`, domHandlerStr);
}

async function executeWebFunction(eventKey, argv1) {
  console.log("executeWebFunction", eventKey, argv1);
  return new Promise((resolve, reject) => {
    const callback = (event) => {
      console.log("callback", eventKey, event);
      document.removeEventListener(eventKey + "Callback", callback);
      if (event.detail.success) {
        resolve(event.detail.data);
      } else {
        reject(new Error(event.detail.data));
      }
    };
    document.addEventListener(eventKey + "Callback", callback);
    const event = new CustomEvent(eventKey, {
      detail: argv1,
    });
    document.dispatchEvent(event);
  });
}

async function parseDomHandlerFns(domHandlerObject) {
  const isDomHandlerValid = await executeWebFunction(
    "parseDomHandlerFns",
    domHandlerObject
  );
  console.log("parseDomHandlerFns", isDomHandlerValid);
  return isDomHandlerValid;
}

[
  "takeChatSessions",
  "switchSession",
  "extractChatHistory",
  "clearInput",
  "appendInput",
  "submitInput",
].forEach(async (eventKey) => {
  domFns[eventKey] = async function (argv1) {
    return await executeWebFunction(eventKey, argv1);
  };
});

async function settingDomHandler(domHandlerStr) {
  console.log("settingDomHandler");
  try {
    const domHandlerObject = JSON.parse(domHandlerStr);
    isDomHandlerValid = await parseDomHandlerFns(domHandlerObject);
  } catch (e) {
    console.error("settingDomHandler error", e);
    isDomHandlerValid = false;
  }
}

async function loadStorageData() {
  apikey = getApiKey();
  conversationId = getConversationId();
}
loadStorageData();

// 监听自动回复开关和apikey
console.log("Content script loaded on:", window.location.href);
console.log("Document ready state:", document.readyState);

// localStorage操作函数
function getLocalStorageData() {
  return {
    apikey: getApiKey(),
    conversationId: getConversationId(),
    autoReplyEnabled,
  };
}

// 监听来自popup.js的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("Content script received message:", message);

  if (message.type === "init") {
    // 响应popup.js的初始化请求
    const data = getLocalStorageData();
    sendResponse({ success: true, data });
    return true;
  }

  if (message.type === "save_apikey") {
    // 保存ApiKey和conversation_id
    setApiKey(message.data.apikey);
    setConversationId(message.data.conversationId);
    sendResponse({ success: true });
    return true;
  }

  if (message.type === "parse_dom") {
    parseDom()
      .then(() => {
        sendResponse({ result: "解析成功" });
      })
      .catch((err) => {
        sendResponse({ result: "解析失败 " + err });
      });
    return true;
  }

  if (message.type === "toggle_auto_reply") {
    autoReplyEnabled = message.autoReplyEnabled;
    if (autoReplyEnabled) {
      startAutoReply();
    } else {
      clearTimeout(autoReplyTimer);
    }

    sendResponse({ success: true, enabled: autoReplyEnabled });
    return true;
  }

  if (message.type === "stream_data" && streamCallback) {
    streamCallback(message.data);
  }
});

function getCleanHtml() {
  const clone = document.documentElement.cloneNode(true);
  // 移除script/style等
  clone
    .querySelectorAll("script,style,noscript,iframe")
    .forEach((e) => e.remove());
  return clone.outerHTML;
}

function getScreenshot() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "capture_screenshot" }, (res) => {
      resolve(res.screenshot);
    });
  });
}

// 通过background script代理API请求
function proxyApiRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      {
        type: "api_request",
        url,
        method: options.method || "GET",
        headers: options.headers || {},
        body: options.body,
        streaming: options.streaming || false,
      },
      (response) => {
        if (response && response.success) {
          if (options.streaming) {
            // 流式请求不需要立即resolve，等待streamCallback处理
            resolve();
          } else {
            resolve(response.data);
          }
        } else {
          reject(new Error(response?.error || "API request failed"));
        }
      }
    );
  });
}

async function parseDom() {
  console.log("parseDom");
  // 1. 获取截图和html
  const [screenshot, html] = await Promise.all([
    getScreenshot(),
    Promise.resolve(getCleanHtml()),
  ]);

  // 2. 调用 send-message-v2
  try {
    const data2 = await proxyApiRequest(
      "https://api.gptbots.ai/v2/conversation/message",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apikey}`,
        },
        body: JSON.stringify({
          conversation_id: conversationId,
          response_mode: "blocking",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: html },
                {
                  type: "image",
                  image: {
                    name: "website_screenshot",
                    format: "png",
                    base64_content: screenshot.split(",")[1],
                  },
                },
              ],
            },
          ],
        }),
      }
    );
    if (
      data2.output &&
      data2.output.length > 0 &&
      data2.output[0].content &&
      data2.output[0].content.text
    ) {
      try {
        await settingDomHandler(data2.output[0].content.text);
        if (isDomHandlerValid) {
          setDomHandler(data2.output[0].content.text);
        } else {
          console.log("domHandler is not valid", domHandlerObject);
        }
      } catch (e) {
        domFns = null;
      }
    }
  } catch (error) {
    console.error("Failed to send message:", error);
    return;
  }
}

async function startAutoReply() {
  if (!isDomHandlerValid) {
    const domHandlerStr = getDomHandler();
    await settingDomHandler(domHandlerStr);
  }
  if (!isDomHandlerValid) {
    await parseDom();
  }
  if (!isDomHandlerValid) {
    return;
  }
  clearTimeout(autoReplyTimer);
  autoReplyLoop();
}

async function replyCurrentSessionOndemand() {
  console.log("replyCurrentSessionOndemand");
  if (!autoReplyEnabled) {
    console.log("autoReplyEnabled is false");
    return;
  }
  let chatHistory;
  try {
    chatHistory = await domFns.extractChatHistory();
  } catch (e) {
    console.error("extractChatHistory error", e);
    return;
  }
  if (!chatHistory || !chatHistory.session || chatHistory.mode == "Multi") {
    console.log("chatHistory is not valid", chatHistory);
    return;
  }
  if (
    replyTimeMap[chatHistory.session] &&
    Date.now() - replyTimeMap[chatHistory.session] < 15000
  ) {
    return;
  }
  if (
    chatHistory.history.length &&
    chatHistory.history[chatHistory.history.length - 1].type == "user"
  ) {
    // 聊天记录有更新，自动回复
    await autoReplyToSession(chatHistory);
  }
}

async function autoReplyLoop() {
  console.log("autoReplyLoop");
  if (!autoReplyEnabled) {
    console.log("autoReplyEnabled is false");
    return;
  }
  if (!isDomHandlerValid) {
    console.log("isDomHandlerValid is false");
    return;
  }
  // 1. 检查当前会话
  await replyCurrentSessionOndemand();

  // 2. 检查所有会话 new 状态
  console.log("检查所有会话 new 状态");
  let sessions;
  try {
    sessions = await domFns.takeChatSessions();
  } catch (e) {
    console.error("takeChatSessions error", e);
  }
  if (Array.isArray(sessions)) {
    for (const sess of sessions) {
      if (sess.new && !sess.active) {
        await domFns.switchSession(sess.session);
        break;
      }
    }
  }
  autoReplyTimer = setTimeout(autoReplyLoop, 3000);
}

async function autoReplyToSession(chatHistory) {
  console.log("autoReplyToSession", chatHistory);
  // 1. 清空输入框
  try {
    await domFns.clearInput();
  } catch {}
  // 2. 调用 send-message-v2，response_mode: streaming
  try {
    return new Promise((resolve, reject) => {
      streamCallback = async (msg) => {
        console.log("streamCallback", msg);
        if (msg.code === 3 && msg.data) {
          try {
            await domFns.appendInput(msg.data);
          } catch {}
        }
        if (msg.code == 0) {
          try {
            replyTimeMap[chatHistory.session] = Date.now();
            await domFns.submitInput();
          } catch {}
          streamCallback = null;
          resolve();
        } else if (msg.code < 0) {
          streamCallback = null;
          reject(new Error("Stream ended with error"));
        }
      };

      // console.log("stream chat start");
      proxyApiRequest("https://api.gptbots.ai/v2/conversation/message", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apikey}`,
        },
        body: JSON.stringify({
          conversation_id: conversationId,
          messages: chatHistory.history.map((item) => ({
            role: item.type,
            content: item.content,
          })),
          response_mode: "streaming",
        }),
        streaming: true,
      }).catch((error) => {
        console.log("proxyApiRequest error", error);
        streamCallback = null;
        reject(error);
      });
    });
  } catch (e) {
    streamCallback = null;
  }
}

function startInjectScript() {
  var scriptClicElements = document.createElement("script");
  scriptClicElements.src = chrome.runtime.getURL("FW_scripts/inject.js");
  (document.head || document.documentElement).appendChild(scriptClicElements);
  console.log("scriptClicElements");
}
startInjectScript();
console.log("startInjectScript end");
