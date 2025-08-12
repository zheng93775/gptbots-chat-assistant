const apikeyInput = document.getElementById("apikey");
const saveBtn = document.getElementById("save");
const statusDiv = document.getElementById("status");
const parserBtn = document.getElementById("parser");
const toggleBtn = document.getElementById("toggle");

let hasValidApikey = false;
let autoReplyEnabled = false;

// 初始化时发送消息给content script
function initPopup() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]) {
      chrome.tabs.sendMessage(tabs[0].id, { type: "init" }, (response) => {
        if (response && response.success) {
          // 从content script获取数据并更新UI
          if (response.data && response.data.apikey) {
            hasValidApikey = true;
            const apikey = response.data.apikey;
            apikeyInput.value =
              apikey.substring(0, 8) +
              "*".repeat(Math.max(0, apikey.length - 8));
          }
          autoReplyEnabled = response.data.autoReplyEnabled || false;
          updateToggleBtn(autoReplyEnabled);
        }
      });
    }
  });
}

// 页面加载完成后初始化
document.addEventListener("DOMContentLoaded", initPopup);

function updateToggleBtn(enabled) {
  toggleBtn.textContent = enabled ? "停用自动回复" : "启用自动回复";
  toggleBtn.style.background = enabled ? "#f66" : "#4caf50";
  toggleBtn.style.color = "#fff";
}

saveBtn.onclick = async () => {
  const apikey = apikeyInput.value.trim();
  if (!apikey) {
    statusDiv.textContent = "ApiKey不能为空";
    return;
  }
  statusDiv.textContent = "校验中...";
  // 随机生成8位user_id
  const user_id = Array.from({ length: 8 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26))
  ).join("");
  try {
    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        {
          type: "api_request",
          url: "https://api.gptbots.ai/v1/conversation",
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apikey}`,
          },
          body: JSON.stringify({ user_id }),
        },
        (res) => {
          if (res && res.success) {
            resolve(res.data);
          } else {
            reject(new Error(res?.error || "API request failed"));
          }
        }
      );
    });

    if (response.conversation_id) {
      // 发送消息给content script保存数据
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(
            tabs[0].id,
            {
              type: "save_apikey",
              data: {
                apikey: apikey,
                conversationId: response.conversation_id,
              },
            },
            (response) => {
              if (response && response.success) {
                hasValidApikey = true;
                statusDiv.textContent = "ApiKey有效，已保存";
                apikeyInput.value =
                  apikey.substring(0, 8) +
                  "*".repeat(Math.max(0, apikey.length - 8));
              } else {
                statusDiv.textContent = "保存失败";
              }
            }
          );
        }
      });
    } else {
      statusDiv.textContent = "无效ApiKey: " + (response.message || "未知错误");
    }
  } catch (e) {
    statusDiv.textContent = "网络错误或ApiKey无效";
  }
};

parserBtn.onclick = () => {
  console.log("parserBtn.onclick");
  if (!hasValidApikey) {
    statusDiv.textContent = "请先填写并保存有效的ApiKey";
    return;
  }
  statusDiv.textContent = "开始解析...";
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]) {
      chrome.tabs.sendMessage(
        tabs[0].id,
        {
          type: "parse_dom",
        },
        (response) => {
          if (response && response.result) {
            statusDiv.textContent = response.result;
          } else {
            statusDiv.textContent = "解析失败";
          }
        }
      );
    }
  });
};

toggleBtn.onclick = () => {
  console.log("toggleBtn.onclick");
  if (!autoReplyEnabled && !hasValidApikey) {
    statusDiv.textContent = "请先填写并保存有效的ApiKey";
    return;
  }
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]) {
      chrome.tabs.sendMessage(
        tabs[0].id,
        {
          type: "toggle_auto_reply",
          autoReplyEnabled: !autoReplyEnabled,
        },
        () => {
          autoReplyEnabled = !autoReplyEnabled;
          updateToggleBtn(autoReplyEnabled);
        }
      );
    }
  });
};

// 监听来自content script的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "update_auto_reply_enabled") {
    autoReplyEnabled = message.autoReplyEnabled;
    updateToggleBtn(autoReplyEnabled);
  } else if (message.type === "update_status_message") {
    statusDiv.textContent = message.statusMessage;
  }
});
