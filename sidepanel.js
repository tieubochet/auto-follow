let followed = 0
let target = 25 

function addLog(message) {
  const logBox = document.getElementById('logBox')
  const time = new Date().toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const logItem = document.createElement('div')
  logItem.className = 'log-item'
  logItem.innerHTML = `<span class="log-time">[${time}]</span> ${message}`
  logBox.appendChild(logItem)
  logBox.scrollTop = logBox.scrollHeight 
}

document.getElementById('startBtn').addEventListener('click', () => {
  const user = document.getElementById('username').value.trim()
  if (user) {
    document.getElementById('startBtn').innerText = "Đang chạy..."
    followed = 0
    document.getElementById('followedCount').innerText = followed
    document.getElementById('targetCount').innerText = target
    addLog(`🚀 Bắt đầu quét follower của @${user}`)
    chrome.runtime.sendMessage({ action: "START", username: user })
  } else {
    alert("Chưa điền username kìa má")
  }
})

document.getElementById('stopBtn').addEventListener('click', () => {
  document.getElementById('startBtn').innerText = "Bắt đầu quy trình"
  addLog("🛑 Đã dừng tool")
  chrome.runtime.sendMessage({ action: "STOP" })
})

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "LOG") {
    addLog(msg.message)
  }
  if (msg.action === "FOLLOW_SUCCESS") {
    followed++
    document.getElementById('followedCount').innerText = followed
    let remain = target - followed
    document.getElementById('targetCount').innerText = remain > 0 ? remain : 0
  }
})

// Vừa mở tool lên là chào liền
addLog("👋 Degen Follower đã sẵn sàng!")