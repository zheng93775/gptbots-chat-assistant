chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "capture_screenshot") {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
      sendResponse({ screenshot: dataUrl });
    });
    return true; // 异步响应
  }

  if (msg.type === "api_request") {
    // 代理 API 请求
    fetch(msg.url, {
      method: msg.method || "GET",
      headers: msg.headers || {},
      body: msg.body,
    })
      .then((response) => {
        if (msg.streaming) {
          // 流式响应处理
          const reader = response.body.getReader();
          const decoder = new TextDecoder("utf-8");
          let buffer = "";

          function readStream() {
            return reader.read().then(({ value, done }) => {
              if (value) {
                buffer += decoder.decode(value, { stream: true });
                // 处理SSE流
                let lines = buffer.split("\n");
                buffer = lines.pop();
                for (let line of lines) {
                  if (!line.trim()) continue;
                  try {
                    if (line.startsWith("data:")) {
                      line = line.slice(5).trim();
                    }
                    const msg = JSON.parse(line);
                    // 发送流式数据到content script
                    chrome.tabs.sendMessage(sender.tab.id, {
                      type: "stream_data",
                      data: msg,
                    });
                  } catch (e) {
                    // 忽略解析错误
                    console.log("stream data parse error", e);
                  }
                }
              }
              if (!done) {
                return readStream();
              }
            });
          }

          readStream()
            .then(() => {
              sendResponse({ success: true, streaming: true });
            })
            .catch((error) => {
              sendResponse({ success: false, error: error.message });
            });
        } else {
          // 普通响应处理
          return response.json();
        }
      })
      .then((data) => {
        if (!msg.streaming) {
          sendResponse({ success: true, data });
        }
      })
      .catch((error) => {
        sendResponse({ success: false, error: error.message });
      });
    return true; // 异步响应
  }
});
