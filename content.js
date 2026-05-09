let followedInSession = []
let processedCells = new Set()
let hasScrolledToBottom = false

const MAX_DIFFERENCE = 5000
const FOLLOW_LIMIT = 1
const FOLLOW_WINDOW = 30 * 60 * 1000

let followTimestamps = []
let scannedProfiles = new Set()

function registerFollow() {
  followTimestamps.push(Date.now())

  chrome.runtime.sendMessage({
    action: "LOG",
    message: `📌 Follow count: ${followTimestamps.length}/${FOLLOW_LIMIT}`
  })
}

async function checkAndFollow() {
  const { isRunning } = await chrome.storage.local.get("isRunning")
  if (!isRunning) return
  if (!hasScrolledToBottom) {
    await scrollUntilEnd()

    await new Promise(r => setTimeout(r, 2000))
  }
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
    
    const profileLink = cell.querySelector('a[href^="/"][role="link"]')
    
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
    const followingLink = document.querySelector('#layers a[href$="/following"], [data-testid="HoverCard"] a[href*="/following"]')
    const followersLink = document.querySelector('#layers a[href$="/verified_followers"], [data-testid="HoverCard"] a[href*="/verified_followers"]')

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
        await waitIfLimitReached()
        const stillRunning =
          (await chrome.storage.local.get("isRunning")).isRunning

        if (!stillRunning) {
          return
        }
        const freshFollowBtn = cell.querySelector('[data-testid$="-follow"]')
        if (freshFollowBtn) {
            freshFollowBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
            registerFollow()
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
             registerFollow()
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
      followTimestamps.push(Date.now())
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
    chrome.runtime.sendMessage({
      action: "LOG",
      message: `📭 Đã check hết toàn bộ user trong list`
    })

    hasScrolledToBottom = false

    const moved = await openNextProfile()

    if (!moved) {
      chrome.runtime.sendMessage({
        action: "LIST_EMPTY",
        followedUsers: followedInSession
      })

      return
    }

    await new Promise(r => setTimeout(r, 5000))

    setTimeout(() => {
        checkAndFollow()
      }, 2000)
    }
    return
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

function cleanupOldFollowTimestamps() {
  const now = Date.now()

  followTimestamps = followTimestamps.filter(
    t => now - t < FOLLOW_WINDOW
  )
}

async function waitIfLimitReached() {
  cleanupOldFollowTimestamps()

  if (followTimestamps.length < FOLLOW_LIMIT) {
    return false
  }

  const oldest = followTimestamps[0]

  const waitMs =
    FOLLOW_WINDOW - (Date.now() - oldest)

  if (waitMs > 0) {
    chrome.runtime.sendMessage({
      action: "LOG",
      message: `⏳ Đã đủ ${FOLLOW_LIMIT} follow → nghỉ ${Math.ceil(waitMs / 60000)} phút`
    })

    await new Promise(r => setTimeout(r, waitMs))

    chrome.runtime.sendMessage({
      action: "LOG",
      message: `🔥 Hết cooldown → chạy tiếp`
    })
  }

  cleanupOldFollowTimestamps()

  return true
}

async function openNextProfile() {
  chrome.runtime.sendMessage({
    action: "LOG",
    message: `🎲 Đang random user mới...`
  })

  const profileLinks = Array.from(
    document.querySelectorAll(
      '[data-testid="UserCell"] a[href^="/"][role="link"]'
    )
  )

  const validUsers = []

  for (const link of profileLinks) {
    const href = link.getAttribute('href')

    if (!href) continue

    const username = href.replace('/', '').trim()

    if (
      !username ||
      username.includes('/') ||
      scannedProfiles.has(username)
    ) {
      continue
    }

    validUsers.push(username)
  }

  if (validUsers.length === 0) {
    chrome.runtime.sendMessage({
      action: "LOG",
      message: `🛑 Không còn user mới để random`
    })

    return false
  }

  // random user
  const randomUsername =
    validUsers[
      Math.floor(Math.random() * validUsers.length)
    ]

  scannedProfiles.add(randomUsername)

  const nextUrl =
    `https://x.com/${randomUsername}/followers`

  chrome.runtime.sendMessage({
    action: "LOG",
    message: `➡️ Jump sang ${nextUrl}`
  })

  window.location.href = nextUrl

  await new Promise(r => setTimeout(r, 7000))

  processedCells.clear()
  hasScrolledToBottom = false

  return true
}

async function scrollUntilEnd() {
  let lastHeight = 0
  let sameCount = 0

  chrome.runtime.sendMessage({
    action: "LOG",
    message: "📜 Đang quét hết list user..."
  })

  while (sameCount < 3) {
    window.scrollBy({
      top: 1200,
      behavior: 'smooth'
    })

    await new Promise(r => setTimeout(r, 3000))

    const currentHeight = document.body.scrollHeight

    if (currentHeight === lastHeight) {
      sameCount++
    } else {
      sameCount = 0
      lastHeight = currentHeight
    }
  }

  hasScrolledToBottom = true

  chrome.runtime.sendMessage({
    action: "LOG",
    message: "✅ Đã load hết list"
  })
}


chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "DO_NEXT_FOLLOW") {
    checkAndFollow()
  }
})

chrome.storage.local.get("isRunning", (data) => {
  if (data.isRunning) setTimeout(checkAndFollow, 3000)
})