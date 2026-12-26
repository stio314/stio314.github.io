import { confirmChoice } from './confirm.js'
import { EventHandler } from './eventhandler.js'
import { MessageBroadcaster, MessageReceiver, Event } from './message.js'

import { get, set, update } from 'https://cdn.jsdelivr.net/npm/idb-keyval@6.3.0/+esm'
import jszip from 'https://cdn.jsdelivr.net/npm/jszip@3.10.2/+esm'
import { convertOffscreenToBlob } from './util.js'

const saveEntryTemplate = document.querySelector('.save-entry-template').content
const SAVE_LIST_KEY = 'BOX_SAVE_LIST'

function generateId() {
    const S4 = function () {
        return (((1 + Math.random()) * 0x10000) | 0).toString(16).substring(1)
    }

    return (S4() + S4() + '-' + S4() + '-' + S4() + '-' + S4() + '-' + S4() + S4() + S4())
}

async function requestPersistentStorage() {
    console.log('requesting persistent storage')

    if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted()
        if (isPersisted) {
            console.log('already persisted')
            return true
        }

        const request = await navigator.storage.persist()
        if (request) {
            console.log('persistent storage granted')
        } else {
            console.log('persistent storage not granted')
        }

        return request
    }

    return false
}

// BOX_SAVE_LIST will be an array of objects
/* 
    [
        {
            id: id string,
            date: timestamp (probably from Date.now()),
            canvas: Blob (of the canvas image data),
            slots: [Blob, Blob, Blob...],
            activeSlot: number of active slot at time of saving,
            totalSize: total approximate size on disk (in bytes)
        }
    ]
*/


async function convertCanvasToBlob(canvas) {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            resolve(blob)
        })
    })
}
async function convertSlotsToBlob(slots) {
    const offscreen = new OffscreenCanvas(600, 400)
    const ctx = offscreen.getContext('2d')

    const slotsBlob = []

    for (let data of slots) {
        ctx.putImageData(new ImageData(new Uint8ClampedArray(data), 600, 400), 0, 0)

        const blob = await convertOffscreenToBlob(offscreen)
        slotsBlob.push(blob)
    }

    return slotsBlob
}

class SaveEntry {
    constructor(canvasBlob, slotsBlob, activeSlot, id = null) {
        this.id = id === null ? generateId() : id
        this.date = Date.now()

        this.canvas = canvasBlob
        this.slots = slotsBlob
        this.activeSlot = activeSlot

        this.totalSize = this.calculateTotalSize()
    }

    calculateTotalSize() {
        const canvasTotalSize = this.canvas.size
        const slotsTotalSize = this.slots.reduce((slotsTotalSize, blob) => slotsTotalSize + blob.size, 0)
        
        return canvasTotalSize + slotsTotalSize
    }
}

export class SaveHandler {
    elements = {}
    requestedPersistentStorage = false

    addEventHandlers() {
        this.eventHandler.add('closeSaveModal', () => {
            this.closeModal()
        })
    }

    constructor(openModalButton, modal) {
        this.elements.modal = modal

        this.elements.openModalButton = openModalButton
        this.elements.closeModalButton = modal.querySelector('.close-save-modal')
        this.elements.saveNew = modal.querySelector('.save-new')
        this.elements.saveList = modal.querySelector('.save-list')
        
        this.eventHandler = new EventHandler(this, 'SaveHandler')
        this.addEventHandlers()

        this.messageBroadcaster = new MessageBroadcaster(this)
        this.messageReceiver = new MessageReceiver(this)

        this.elements.saveNew.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('requestNewSaveEntry')
            )
        })

        this.elements.openModalButton.addEventListener('click', () => {
            this.openModal()
        })
        this.elements.closeModalButton.addEventListener('click', () => {
            this.closeModal()
        })
    }

    async setupSaveEntryElement(element, saveEntry) {
        // draw saved canvas state to preview
        const previewImage = await createImageBitmap(saveEntry.canvas)
        element.querySelector('.save-preview').getContext('2d').drawImage(previewImage, 0, 0)

        // populate date, number of slots, approximate size
        const entryDate = new Date(saveEntry.date)
        element.querySelector('.save-date').innerText = `${entryDate.getFullYear()}-${(entryDate.getMonth() + 1).toString().padStart(2, '0')}-${(entryDate.getDate()).toString().padStart(2, '0')} ${entryDate.getHours().toString().padStart(2, '0')}:${entryDate.getMinutes().toString().padStart(2, '0')}:${entryDate.getSeconds().toString().padStart(2, '0')}`    
        element.querySelector('.save-slots').innerText = `${saveEntry.slots.length} save state slot(s)`
        element.querySelector('.save-size').innerText = `~${(saveEntry.totalSize / 1000).toFixed(2)} KB`

        element.querySelector('.save-entry-download').addEventListener('click', () => {
            confirmChoice(
                `would you like to download all images from this save in a .zip file?`,
                () => this.downloadSaveEntry(saveEntry.id)
            )
        })
        element.querySelector('.save-entry-replace').addEventListener('click', () => {
            confirmChoice(
                `would you like to overwrite the selected save with the current session?<br><br><b>this cannot be undone!</b>`,
                () => this.messageBroadcaster.notify(
                    this,
                    new Event('requestReplaceSaveEntry', { id: saveEntry.id })
                )
            )
        })
        element.querySelector('.save-entry-load').addEventListener('click', () => {
            confirmChoice(
                `would you like to load the selected save?<br><br><b>this will overwrite the contents of the current canvas!</b>`,
                () => this.loadSaveEntry(saveEntry.id)
            )
        })
        element.querySelector('.save-entry-delete').addEventListener('click', () => {
            confirmChoice(
                `would you like to delete the selected save?<br><br><b>this cannot be undone!</b>`,
                () => this.deleteSaveEntry(saveEntry.id)
            )
        })

        previewImage.close()
    }

    async getSaveList() {
        const saveList = await get(SAVE_LIST_KEY)
        if (saveList === undefined) {
            await set(SAVE_LIST_KEY, [])        
            return []
        }

        return saveList
    }

    async rebuildSaveListDisplay() {
        const saveList = await this.getSaveList()

        // clear current list display, rebuild from scratch
        // probably run on save creation, save deletion, when modal is opened

        // build elements
        const saveEntryElements = []
        for (let saveEntry of saveList) {
            const saveEntryElement = saveEntryTemplate.cloneNode(true).querySelector('.save-entry')
            await this.setupSaveEntryElement(saveEntryElement, saveEntry)

            saveEntryElements.push(saveEntryElement)
        }

        this.elements.saveList.querySelectorAll('.save-entry').forEach((el) => el.remove())
        this.elements.saveList.append(...saveEntryElements)
    }

    async createNewSaveEntry(canvas, slots, activeSlot) {
        const saveList = await this.getSaveList()

        const canvasBlob = await convertCanvasToBlob(canvas)
        const slotsBlob = await convertSlotsToBlob(slots)

        // code to create new save
        const saveEntry = new SaveEntry(canvasBlob, slotsBlob, activeSlot)
        saveList.unshift(saveEntry)

        // update saves in storage
        await set(SAVE_LIST_KEY, saveList)

        // rebuild list display
        await this.rebuildSaveListDisplay()
    }

    async replaceSaveEntry(idToReplace, canvas, slots, activeSlot) {
        const saveList = await this.getSaveList()
        const indexToReplace = saveList.findIndex((saveEntry) => saveEntry.id === idToReplace)

        if (indexToReplace === -1) {
            alert('trying to modify invalid save entry; cancelling')
            this.rebuildSaveListDisplay()
            return
        }

        const canvasBlob = await convertCanvasToBlob(canvas)
        const slotsBlob = await convertSlotsToBlob(slots)

        // code to replace save
        const saveEntry = new SaveEntry(canvasBlob, slotsBlob, activeSlot, idToReplace)
        saveList[indexToReplace] = saveEntry

        // update saves in storage
        await set(SAVE_LIST_KEY, saveList)

        // rebuild list display
        await this.rebuildSaveListDisplay()
    }

    async loadSaveEntry(id) {
        const saveList = await this.getSaveList()
        const saveEntry = saveList.find((saveEntry) => saveEntry.id === id)

        this.messageBroadcaster.notify(
            this,
            new Event('requestLoadSaveEntry', { saveEntry: saveEntry })
        )
    }

    async deleteSaveEntry(id) {
        const saveList = await this.getSaveList()
        const indexToDelete = saveList.findIndex((saveEntry) => saveEntry.id === id)

        if (indexToDelete === -1) {
            alert('trying to modify invalid save entry; cancelling')
            this.rebuildSaveListDisplay()
            return
        }

        saveList.splice(indexToDelete, 1)

        // update saves in storage
        await set(SAVE_LIST_KEY, saveList)

        // rebuild list display
        await this.rebuildSaveListDisplay()
    }

    async downloadSaveEntry(id) {
        const saveList = await this.getSaveList()
        const index = saveList.findIndex((saveEntry) => saveEntry.id === id)

        if (index === -1) return alert('trying to download invalid save entry; cancelling')

        const saveEntry = saveList[index]
        const zip = new jszip()

        saveEntry.slots.forEach((blob, index) => {
            const extension = blob.type.split('/')[1] || 'png'
            const filename = `box-save-${index + 1}.${extension}`

            zip.file(filename, blob)
        })

        const zipBlob = await zip.generateAsync({ type: 'blob' })

        const url = URL.createObjectURL(zipBlob)
        const link = document.createElement('a')

        link.href = url
        link.download = `box-save-${saveEntry.date}`

        link.click()

        URL.revokeObjectURL(url)
    }

    async openModal() {
        await this.rebuildSaveListDisplay()
        this.elements.modal.classList.remove('hidden')

        if (!this.requestedPersistentStorage) {
            await requestPersistentStorage()
            this.requestedPersistentStorage = true
        }
        
        this.messageBroadcaster.notify(
            this,
            new Event('toolboxDisableKeyboardShortcuts')
        )
    }
    closeModal() {
        this.elements.modal.classList.add('hidden')
        
        this.messageBroadcaster.notify(
            this,
            new Event('toolboxEnableKeyboardShortcuts')
        )
    }
}