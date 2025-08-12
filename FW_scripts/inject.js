console.log("inject.js");

let domFns = {};

// domHandler 函数字符串转函数
function parseDomHandlerFns(domHandler) {
  domFns = {};
  for (const key of Object.keys(domHandler)) {
    if (typeof domHandler[key] === "string") {
      try {
        // eslint-disable-next-line no-new-func
        domFns[key] = new Function("return " + domHandler[key])();
      } catch (e) {
        console.log("parseDomHandlerFns error", e);
        domFns[key] = null;
      }
    }
  }
  return !!(
    domFns.takeChatSessions &&
    domFns.switchSession &&
    domFns.extractChatHistory &&
    domFns.clearInput &&
    domFns.appendInput &&
    domFns.submitInput
  );
}

function registerEvent(eventKey, callback) {
  document.addEventListener(eventKey, function (event) {
    const result = callback(event.detail);
    const customEvent = new CustomEvent(eventKey + "Callback", {
      detail: result,
    });
    document.dispatchEvent(customEvent);
  });
}

registerEvent("parseDomHandlerFns", (domHandler) => {
  const isDomHandlerValid = parseDomHandlerFns(domHandler);
  return {
    success: true,
    data: isDomHandlerValid,
  };
});

function registerDomEvent(eventKey) {
  document.addEventListener(eventKey, function (event) {
    let success = false;
    let data;
    if (domFns[eventKey]) {
      try {
        data = domFns[eventKey](event.detail);
        success = true;
      } catch (e) {
        console.log("exec fail", eventKey, e);
      }
    }
    console.log("exec", eventKey, data, success);
    const customEvent = new CustomEvent(eventKey + "Callback", {
      detail: {
        success,
        data,
      },
    });
    document.dispatchEvent(customEvent);
  });
}

[
  "takeChatSessions",
  "switchSession",
  "extractChatHistory",
  "clearInput",
  "appendInput",
  "submitInput",
].forEach((eventKey) => {
  registerDomEvent(eventKey);
});
