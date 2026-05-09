// Ép Chrome mở Side Panel khi click icon
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => console.error(error))

let isRunning = false
let followCount = 0

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "START") {
    isRunning = true
    followCount = 0
    chrome.storage.local.set({ isRunning: true })
    chrome.tabs.create({ url: `https://x.com/${msg.username}/followers` })
  }

  if (msg.action === "STOP") {
    isRunning = false
    chrome.storage.local.set({ isRunning: false })
  }

  if (msg.action === "FOLLOW_SUCCESS") {
    followCount++
    const delay = Math.floor(Math.random() * (7000 - 4000 + 1)) + 4000
    setTimeout(() => {
      if (isRunning) {
        chrome.tabs.sendMessage(sender.tab.id, { action: "DO_NEXT_FOLLOW" })
      }
    }, delay)
  }

  if (msg.action === "LIST_EMPTY") {
    const nextUser = msg.followedUsers[Math.floor(Math.random() * msg.followedUsers.length)]
    if (nextUser) {
      chrome.tabs.update(sender.tab.id, { url: `https://x.com/${nextUser}/followers` })
    }
  }
})