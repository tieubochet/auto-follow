document.getElementById('startBtn').addEventListener('click', () => {
  const user = document.getElementById('username').value.trim()
  if (user) {
    document.getElementById('startBtn').innerText = "Đang chạy..."
    chrome.runtime.sendMessage({ action: "START", username: user })
  } else {
    alert("Chưa điền username kìa má")
  }
})

document.getElementById('stopBtn').addEventListener('click', () => {
  document.getElementById('startBtn').innerText = "Bắt đầu quy trình"
  chrome.runtime.sendMessage({ action: "STOP" })
})