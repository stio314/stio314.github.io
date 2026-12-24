import { confirmChoice } from './confirm.js'

const url = 'https://stio-webhook-server.onrender.com'

function successUI() {
    document.querySelector('.submission-modal .submitting').classList.add('hidden')
    document.querySelector('.submission-modal .success').classList.remove('hidden')
}

function failedUI() {
    document.querySelector('.submission-modal .submitting').classList.add('hidden')
    document.querySelector('.submission-modal .failed').classList.remove('hidden')
}

function resetUI() {
    document.querySelector('.submission-modal .submitting').classList.remove('hidden')
    document.querySelector('.submission-modal .success').classList.add('hidden')
    document.querySelector('.submission-modal .failed').classList.add('hidden')
}

function download(canvas) {
    canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')

        link.href = url
        link.download = `your_art_${Date.now()}`

        link.click()

        URL.revokeObjectURL(url)
    }, 'image/png')
}

function isEmptyCanvas(imageData) {
    let empty = true
    for (let i = 0; i < imageData.length; i += 4) {
        if (imageData[i] !== 255 || imageData[i + 1] !== 255 || imageData[i + 2] !== 255) {
            empty = false
            break
        }
    }

    return empty
}

function submit(submissionText, submissionImage, successFn, failFn) {
    const question = submissionText
    const image = submissionImage

    const data = { image: image }
    if (question !== '') data.question = question

    document.querySelector('.submission-modal').classList.remove('hidden')

    const req = new XMLHttpRequest()

    req.open('POST', `${url}/send`)
    // req.open('POST', `temp`)
    req.setRequestHeader('Content-Type', 'application/json')

    req.onreadystatechange = () => {
        if (req.readyState === 4) {
            if ((req.status >= 200 && req.status < 400) && req.response !== '') {
                successFn()
            } else {
                failFn()
            }

            console.log(req.response)
        }
    }

    req.send(JSON.stringify(data))
}

export function setupSubmission(canvas, ctx, submissionTextElement, submitButton) {
    function doSubmit() {
        const submissionText = submissionTextElement.value.trim()
        const submissionImageData = ctx.getImageData(0, 0, 600, 400).data
        const submissionImage = canvas.toDataURL('image/png').split(',')[1]

        if (isEmptyCanvas(submissionImageData)) return alert('cannot submit empty canvas')

        submit(submissionText, submissionImage, successUI, failedUI)
    }

    submitButton.addEventListener('click', () => {
        confirmChoice(
            `would you like to submit the current canvas?`,
            doSubmit
        )
    })

    document.querySelector('.download-art').addEventListener('click', () => {
        download(canvas)
    })

    document.querySelectorAll('.close-submission-modal').forEach((el) => {
        el.addEventListener('click', () => {
            document.querySelector('.submission-modal').classList.add('hidden')
            resetUI()
        })
    })
}

// multi submit
async function submitAsync(submissionText, submissionImage) {
    return new Promise((resolve, reject) => {
        const question = submissionText
        const image = submissionImage

        const data = { image: image }
        if (question !== '') data.question = question

        const req = new XMLHttpRequest()

        req.open('POST', `${url}/send`)
        req.setRequestHeader('Content-Type', 'application/json')

        req.onreadystatechange = () => {
            if (req.readyState === 4) {
                if ((req.status >= 200 && req.status < 400) && req.response !== '') {
                    console.log('resolve')
                    resolve(req.response)
                } else {
                    console.log('reject')
                    reject(req.response)
                }
            }
        }

        req.send(JSON.stringify(data))
    })
}

function convertToBlobAsync(offscreen) {
    return new Promise((resolve, reject) => {
        offscreen.convertToBlob().then((blob) => {
            resolve(blob)
        }) 
    })
}

function readBlobAsDataURL(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()

        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
    })
}

export async function submitSaveStates(slots, submissionText) {
    const offscreen = new OffscreenCanvas(600, 400)
    const ctx = offscreen.getContext('2d')

    const modal = document.querySelector('.submission-multiple-modal-template').content.cloneNode(true).querySelector('.submission-multiple-modal')
    const modalHeader = modal.querySelector('.submission-multiple-header')
    const modalClose = modal.querySelector('.submission-multiple-close')
    const modalProgress = modal.querySelector('.submission-multiple-progress')

    modalHeader.innerText = `submitting ${slots.length} images`

    modalClose.addEventListener('click', () => {
        modal.remove()
    })

    document.querySelector('main').append(modal)

    let currentSubmitting = 1

    for (let data of slots) {
        const slotProgress = document.createElement('p')
        slotProgress.innerHTML = `submitting image ${currentSubmitting}/${slots.length}... <span class="status">waiting</span>`

        modalProgress.append(slotProgress)

        ctx.putImageData(new ImageData(new Uint8ClampedArray(data), 600, 400), 0, 0)

        const blob = await convertToBlobAsync(offscreen)
        const image = await readBlobAsDataURL(blob)
        
        try {
            await submitAsync(submissionText, image.split(',')[1])
            slotProgress.querySelector('.status').innerText = 'SUCCESS'
        } catch (error) {
            slotProgress.querySelector('.status').innerText = 'FAILED'
        }

        currentSubmitting++
    }
    
    modalHeader.innerText = `finished submitting ${slots.length} images`
    modalClose.removeAttribute('disabled')
}