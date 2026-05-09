let followedInSession = []
let processedCells = new Set()
const MAX_DIFFERENCE = 5000

async function checkAndFollow() {
  const { isRunning } = await chrome.storage.local.get("isRunning")
  if (!isRunning) return

  const userCells = Array.from(document.querySelectorAll('[data-testid="UserCell"]'))
  let foundTarget = false

  for (let cell of userCells) {
    // chốt chặn bắt lệnh dừng ngay lập tức
    const checkState = await chrome.storage.local.get("isRunning")
    if (!checkState.isRunning) {
      chrome.runtime.sendMessage({ action: "LOG", message: "🛑 Đã ngắt ngang quy trình soi info" })
      return
    }

    if (processedCells.has(cell)) continue
    processedCells.add(cell)

    const isVerified = cell.querySelector('svg[data-testid="icon-verified"]') || cell.querySelector('svg[aria-label="Verified account"]')
    if (!isVerified) continue 

    // Nâng cấp quả bắt nút Follow: kẹp thêm aria-label và check keyword để không hụt
    // CHIÊU MỚI: Bắt chữ! Quét tất cả button, móc thằng nào có chữ Follow hoặc Theo dõi
    const allButtons = Array.from(cell.querySelectorAll('button'))
    const followBtn = allButtons.find(btn => {
      const text = btn.innerText.trim().toLowerCase()
      return text === 'follow' || text === 'theo dõi'
    })
    
    const profileLink = cell.querySelector('a[role="link"]')
    
    // Đã follow rồi (nút thành Following) hoặc lỗi không thấy link thì next
    if (!followBtn || !profileLink) continue

    const username = profileLink.getAttribute('href').replace('/', '')
    chrome.runtime.sendMessage({ action: "LOG", message: `👀 Đang soi info @${username}...` })

    cell.scrollIntoView({ behavior: 'smooth', block: 'center' })
    await new Promise(r => setTimeout(r, 2000)) 

    // Bắn PointerEvent thay vì MouseEvent để xuyên thủng hàng rào của X
    const eventOpts = { bubbles: true, cancelable: true, view: window }
    const hoverEvents = ['pointerenter', 'pointerover', 'mouseover', 'mouseenter']
    
    hoverEvents.forEach(evt => {
        profileLink.dispatchEvent(new PointerEvent(evt, eventOpts))
    })

    // Bồi thêm phát hover thẳng vào cái ảnh avatar (thường avatar nhạy hover hơn link text)
    const avatar = cell.querySelector('img')
    if (avatar) {
        hoverEvents.forEach(evt => {
            avatar.dispatchEvent(new PointerEvent(evt, eventOpts))
        })
    }
    
    await new Promise(r => setTimeout(r, 3500)) 

    // Moi móc hover card trong div#layers (nơi X hay giấu portal popup)
    const followingLink = document.querySelector('#layers a[href$="/following"], [data-testid="hoverCard"] a[href*="/following"]')
    const followersLink = document.querySelector('#layers a[href$="/followers"], [data-testid="hoverCard"] a[href*="/followers"]')

    if (followingLink && followersLink) {
      const following = parseNumber(followingLink.innerText)
      const followers = parseNumber(followersLink.innerText)

      let isEligible = false
      if (following > 50) {
        if (following > followers) {
          isEligible = true 
        } else {
          const diff = followers - following
          if (followers >= 2000 && diff <= 800) {
            isEligible = true 
          } else if (followers < 2000 && diff <= 400) {
            isEligible = true 
          }
        }
      }

      if (isEligible) {
        chrome.runtime.sendMessage({ action: "LOG", message: `✅ Bú! Đã follow @${username}` })
        
        // fix luôn quả click bị stale ở đây
        const freshFollowBtn = cell.querySelector('[data-testid$="-follow"]')
        if (freshFollowBtn) {
            freshFollowBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
        }
        
        if (username) followedInSession.push(username)
        foundTarget = true
        
        profileLink.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }))
        profileLink.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
        profileLink.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
        
        chrome.runtime.sendMessage({ action: "FOLLOW_SUCCESS" })
        break 
      } else {
         if(Number.isNaN(following) || Number.isNaN(followers)) {
             chrome.runtime.sendMessage({ action: "LOG", message: `⚠️ Card rỗng, nhưng vớ được chữ Follow nên bú đại @${username}!` })
             followBtn.click()
             if (username) followedInSession.push(username)
             foundTarget = true
             chrome.runtime.sendMessage({ action: "FOLLOW_SUCCESS" })
             break
         } else {
             chrome.runtime.sendMessage({ action: "LOG", message: `❌ Chê! Chỉ số @${username} lệch quá bỏ qua` })
         }
      }
    } else {
      // MÙ MẶT: Bắt được chữ Follow nhưng không móc được Hover Card -> nhắm mắt click đại
      chrome.runtime.sendMessage({ action: "LOG", message: `⚠️ Mù mắt hover card, vã luôn chữ Follow của @${username}!` })
      followBtn.click()
      if (username) followedInSession.push(username)
      foundTarget = true
      chrome.runtime.sendMessage({ action: "FOLLOW_SUCCESS" })
      
      if (avatar) {
          avatar.dispatchEvent(new MouseEvent('mouseout', eventOpts))
          avatar.dispatchEvent(new MouseEvent('mouseleave', eventOpts))
      }
      break
    }
    
    profileLink.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }))
    profileLink.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    profileLink.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    
    await new Promise(r => setTimeout(r, 1500))
  }

  if (!foundTarget) {
    chrome.runtime.sendMessage({ action: "LOG", message: `🔄 Đang cuộn xuống moi thêm data...` })
    window.scrollBy({ top: 500, left: 0, behavior: 'smooth' })
    await new Promise(r => setTimeout(r, 4000)) 
    
    const isAtBottom = (window.innerHeight + window.scrollY) >= document.body.offsetHeight - 200
    
    if (isAtBottom && followedInSession.length > 0) {
       chrome.runtime.sendMessage({ action: "LOG", message: `🔀 Cạn list! Nhảy sang target khác...` })
       chrome.runtime.sendMessage({ action: "LIST_EMPTY", followedUsers: followedInSession })
    } else {
       checkAndFollow()
    }
  }
}

// giữ nguyên hàm parseNumber và mấy cái Listener ở dưới nha
function parseNumber(str) {
  const match = str.match(/[\d,.]+[KM]?/i)
  if (!match) return NaN
  let val = match[0].toUpperCase().replace(/,/g, '')
  if (val.includes('K')) return parseFloat(val) * 1000
  if (val.includes('M')) return parseFloat(val) * 1000000
  return parseFloat(val)
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "DO_NEXT_FOLLOW") {
    checkAndFollow()
  }
})

chrome.storage.local.get("isRunning", (data) => {
  if (data.isRunning) setTimeout(checkAndFollow, 3000)
})