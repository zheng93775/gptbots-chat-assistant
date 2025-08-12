# 简介

本项目开发一款Chrome浏览器插件，利用GPTBots.AI平台提供的AI能力，能在所有多会话对话聊天的页面中生效，提取页面中当前的对话内容，帮助人类按照语境自动回复消息。

# 概要设计

## 交互

本项目开发的Chrome浏览器插件，在视觉上提供以下交互功能：
* 填写 GPTBots Agent ApiKey
* 启用 / 停用 自动回复消息

## 业务流程

### 1. 用户在浏览器打开网站，进入多会话对话聊天页面

### 2. 填写 GPTBots Agent ApiKey

在Chrome浏览器插件设置里填写 GPTBots Agent ApiKey，插件的代码具备校验ApiKey是否有效的功能，通过 https://www.gptbots.ai/zh_CN/docs/api-reference/conversation-api/create-conversation 文档中的创建对话ID的API进行调用，成功则获得conversation_id以备后续使用，失败则根据返回的message提醒用户错误信息。请求参数的user_id则随机生成8位小写字母即可。

### 3. 启用自动回复消息

用户点击“启用自动回复消息”，本插件的代码提取当前网页的信息，包括
a. 当前页面的截图
b. 当前页面的html dom结构代码（需要移除script标签、style标签等其他和页面结构无关的dom）

按照 https://www.gptbots.ai/zh_CN/docs/api-reference/conversation-api/send-message-v2 文档中的发送消息API，使用前面获得的conversation_id、页面截图、html dom结构，进行API调用。请求参数中 response_mode 指定为 blocking，页面截图则转换成base64_content的格式提交。

在返回的响应体结构中提取 output.content 字符串，通过JSON.parse转成对象（命名为domHandler）。该json对象的所有字段介绍如下:

#### takeChatSessions

获取所有会话基本信息的函数。
此字段的类型是字符串，可以通过js代码将其转换成可实际运行的函数。
该函数返回的数据结构为：

```
[
  {
    "session": "Lily", // 会话名称
    "active": true, // 当前是否是激活状态，处于激活状态的会话，页面上展示其聊天记录。同一时刻只有一个会话是激活状态
    "new": false, // 是否有小红点等特殊标识，有特殊标识的意味着此会话有新消息待查看
  }
]
```

#### switchSession

切换至指定会话的函数。
触发会话对应的dom节点的点击事件，则可以切换至激活状态

#### extractChatHistory

提取当前对话的聊天记录信息的函数。
此字段的类型是字符串，可以通过js代码将其转换成可实际运行的函数。
该函数返回的数据结构为：

```
{
  "mode": "Single / Multi", // Single单聊，Multi是群聊
  "session": "Lily", // 会话名称，如果是Single单聊则可能是正在对话的对方的用户名，如果是Multi群聊则可能是群名称
  "history": [
    { "type": "user", "datetime": "2025-06-01 13:23:59", "username": "Lily", "content": "How are you?" },
    { "type": "assistant", "datetime": "2025-06-01 13:26:51", "username": "me", "content": "Fine." },
  ]
}
```

其中 type=user 是对方发送过来的消息，type=assistant则是我们回复的消息

#### clearInput

清空当前对话输入框的函数。
此字段的类型是字符串，可以通过js代码将其转换成可实际运行的函数。

#### appendInput

往对话框入框中追加文字的函数。
此字段的类型是字符串，可以通过js代码将其转换成可实际运行的函数。

#### submitInput

触发消息发送的函数。
此字段的类型是字符串，可以通过js代码将其转换成可实际运行的函数。


### 4. 自动循环执行

每1秒钟执行一次，执行的任务为：

(1) 调用extractChatHistory获取当前聊天记录，与此会话的前一次聊天记录对比，如果发现有更新的消息，则触发自动回复
(2) 调用takeChatSessions获取所有会话信息，如果发现有new为true的会话，则触发该会话的dom的click事件，切换至该会话的聊天记录，然后检查该聊天记录与之前聊天记录对比是否有更新的消息，有则触发自动回复

### 5. 自动回复机制

先调用 clearInput 清空对话输入框。

按照 https://www.gptbots.ai/zh_CN/docs/api-reference/conversation-api/send-message-v2 文档中的发送消息API，使用前面获得的conversation_id、当前会话聊天记录，进行API调用。请求参数中 response_mode 指定为 streaming，会话聊天记录通过messages字段传入。

SSE流式响应的消息中code=3的消息里data字段的字符串内容，调用 appendInput 将流式响应内容写入输入框。响应结束（有code<=0）时调用 submitInput 提交消息。

### 6. 停用自动回复消息

停止自动循环执行

### 7. 继续自动回复消息

继续每1秒钟一次的自动循环执行。和启用自动回复消息的区别是，启用会先使用截图和html结构去获取domHandler。

# 插件安装与使用说明

1. 克隆或下载本项目到本地。
2. 打开 Chrome 浏览器，进入 扩展程序管理（chrome://extensions/），开启“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择本项目根目录。
4. 安装后，点击浏览器右上角插件图标，填写 GPTBots Agent ApiKey 并保存。
5. 点击“启用自动回复”按钮，插件将在支持的多会话聊天页面自动工作。
6. 如需暂停自动回复，可点击“停用自动回复”。

如遇问题请参考 README 或提交 issue。

# 技术实现说明

## 数据存储
本插件使用localStorage进行数据存储，而不是chrome.storage API。数据按域名分别存储，确保不同网站之间的数据隔离。

## 消息通信
- popup.js 和 content_script.js 之间通过 chrome.runtime.sendMessage 进行通信
- background.js 负责处理API请求代理和截图功能
- 所有数据操作都在content_script.js中进行，通过localStorage存储

