import { confirmChoice } from './confirm.js'
import { EventHandler } from './eventhandler.js'
import { MessageBroadcaster, MessageReceiver, Event } from './message.js'
import { submitSaveStates } from './submit.js'

const MAX_SLOTS = 20

export class SaveStateHandler {
    elements = {}
    slots = []
    activeSlot = 0

    modalShowing = false

    slotElementTemplate = document.querySelector('.save-state-slot-template')

    addEventHandlers() {
        this.eventHandler.add('historyStateChanged', (_, event) => {
            this.updateSlot(this.activeSlot, event.args.data)
        })

        this.eventHandler.add('createNewSlotFromCurrentCanvas', (_, event) => {
            this.addSlot(event.args.data)
        })

        this.eventHandler.add('replaceSlotWithCurrentCanvas', (_, event) => {
            this.updateSlot(event.args.index, event.args.data)
        })
    }

    constructor(openModalButton, modal) {
        this.elements.modal = modal

        this.elements.openModal = openModalButton
        this.elements.submitAll = this.elements.modal.querySelector('.save-state-submit-all')
        this.elements.slotAdd = this.elements.modal.querySelector('.slot-add')
        this.elements.slots = this.elements.modal.querySelector('.save-state-slots')
        
        this.eventHandler = new EventHandler(this, 'SaveStateHandler')
        this.addEventHandlers()

        this.messageBroadcaster = new MessageBroadcaster(this)
        this.messageReceiver = new MessageReceiver(this)

        this.elements.openModal.addEventListener('click', () => {
            if (this.modalShowing) {
                this.hideModal()
            } else {
                this.showModal()
            }
        })

        this.elements.slotAdd.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('requestNewSlotFromCurrentCanvas', {})
            )
        })

        this.elements.submitAll.addEventListener('click', () => {
            confirmChoice(
                `would you like to submit <b>${this.slots.length}</b> image(s)?`,
                () => this.submitAllSlots()
            )
        })
        // initialize slot 0
        this.addSlot(null)
    }

    setupSlotElement(slotElement, index, data) {
        const previewCanvas = slotElement.querySelector('.slot-preview-canvas')
        const previewCanvasCtx = previewCanvas.getContext('2d')
        const previewNumber = slotElement.querySelector('.slot-preview-number')

        slotElement.setAttribute('data-slot', index)

        // visually deselect last active slot
        const lastActive = this.elements.slots.querySelector('.save-state-slot.active')
        if (lastActive) lastActive.classList.remove('active')

        // visually select current active slot
        if (index === this.activeSlot) slotElement.classList.add('active')
        previewNumber.innerText = index + 1
       
        previewCanvasCtx.putImageData(new ImageData(new Uint8ClampedArray(data), 600, 400), 0, 0)
        previewCanvas.addEventListener('click', () => {
            this.setActiveSlot(parseInt(slotElement.dataset.slot))
        })

        const replaceSlotButton = slotElement.querySelector('.slot-replace')
        replaceSlotButton.addEventListener('click', () => {
            confirmChoice(
                `would you like to <b>overwrite</b> the contents of <b>slot ${parseInt(slotElement.dataset.slot) + 1}</b> with the current canvas?<br><br><b>this cannot be undone!</b>`,
                () => this.replaceSlot(parseInt(slotElement.dataset.slot))
            )
        })

        const deleteSlotButton = slotElement.querySelector('.slot-delete')
        deleteSlotButton.addEventListener('click', () => {
            confirmChoice(
                `would you like to <b>delete</b> slot ${parseInt(slotElement.dataset.slot) + 1}?<br><br><b>this cannot be undone!</b>`,
                () => this.deleteSlot(parseInt(slotElement.dataset.slot))
            )
        })
    }

    addSlot(data) {
        if (this.slots.length >= MAX_SLOTS) {
            return console.warn('maximum save state slots hit')
        }

        // fill slot with white if no data given
        if (data === null) {
            data = new Uint8ClampedArray(600 * 400 * 4).fill(255)
        }

        const index = this.slots.length

        this.activeSlot = index

        this.slots.push(data)
        this.addSlotElement(index, data)
    }
    addSlotElement(index, data) {
        const slotElement = this.slotElementTemplate.content.cloneNode(true).querySelector('.save-state-slot')

        this.setupSlotElement(slotElement, index, data)

        this.elements.slotAdd.before(slotElement)
    }

    deleteSlot(index) {
        if (!(index >= 0 && index < this.slots.length)) return console.warn(`invalid save state slot number ${index}`)
        if (this.slots.length === 1) return console.warn('cannot delete with only one slot available')

        const deletingActiveSlot = index === this.activeSlot
        const previousActive = this.activeSlot
        
        this.slots.splice(index, 1)        
        this.deleteSlotElement(index)

        if (index < previousActive) {
            this.activeSlot = previousActive - 1
        } else if (deletingActiveSlot) {
            this.activeSlot = Math.min(previousActive, this.slots.length - 1)
        }

        if (deletingActiveSlot) {
            this.setActiveSlot(this.activeSlot)
        } else {
            this.updateActiveSlotElement(this.activeSlot)
        }

    }
    deleteSlotElement(index) {
        const slotElementToDelete = this.elements.slots.querySelector(`.save-state-slot[data-slot="${index}"]`)
        slotElementToDelete.remove()

        // re establish correct slot numbers
        const slotElements = this.elements.slots.querySelectorAll('.save-state-slot')
        Array.from(slotElements).forEach((el, index) => {
            el.setAttribute('data-slot', index)
            el.querySelector('.slot-preview-number').innerText = index + 1
        })
    }
    
    replaceSlot(index) {
        this.messageBroadcaster.notify(
            this,
            new Event('requestReplaceSlotWithCurrentCanvas', { index: index })
        )
    }

    updateSlot(index, data) {
        if (!(index >= 0 && index < this.slots.length)) return console.warn(`invalid save state slot number ${index}`)
        
        this.slots[index] = data

        // console.log(this.slots)
        this.updateSlotElement(index, data)
    }
    updateSlotElement(index, data) {
        const slotElement = this.elements.slots.querySelector(`.save-state-slot[data-slot="${index}"]`)
        const previewCanvasCtx = slotElement.querySelector('.slot-preview-canvas').getContext('2d')

        previewCanvasCtx.putImageData(new ImageData(new Uint8ClampedArray(data), 600, 400), 0, 0)

        // console.log(slotElement)
    }

    setActiveSlot(index) {
        if (!(index >= 0 && index < this.slots.length)) return console.warn(`invalid save state slot number ${index}`)

        this.activeSlot = index
        this.updateActiveSlotElement(index)

        this.messageBroadcaster.notify(
            this,
            new Event('updateCanvasFromSaveStateSlot', { data: this.slots[this.activeSlot] })
        )
    }
    updateActiveSlotElement(index) {
        // visually deselect last active slot
        const lastActive = this.elements.slots.querySelector('.save-state-slot.active')
        if (lastActive) lastActive.classList.remove('active')

        const newActive = this.elements.slots.querySelector(`.save-state-slot[data-slot="${index}"]`)
        // visually select specified active slot
        newActive.classList.add('active')   
    }

    submitAllSlots() {
        submitSaveStates(this.slots, document.querySelector('.submission-text').value.trim())
    }

    rebuildSlotElements() {
        this.elements.slots.querySelectorAll(`.save-state-slot`).forEach((el) => el.remove())
        
        for (let index = 0; index < this.slots.length; index++) {
            this.addSlotElement(index, this.slots[index])
        }        
    }

    showModal() {
        this.elements.modal.classList.remove('hidden')
        this.elements.openModal.classList.add('active')
        this.modalShowing = true
    }
    hideModal() {
        this.elements.modal.classList.add('hidden')
        this.elements.openModal.classList.remove('active')
        this.modalShowing = false
    }
}