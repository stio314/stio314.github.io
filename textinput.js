import { Event } from './message.js'
import { convertEventPositionToElementSpace } from './paint.js'
import { clamp, rgbToHex } from './util.js'

export class TextInput {
    current = {
        position: [0, 0],

        font: 'monospace',
        size: 18,
        color: [0, 0, 0],
    }

    minSize = 1
    maxSize = 200

    setupDefaults(defaults) {
        this.currentFont = defaults.font
        this.currentSize = defaults.size
    }

    constructor(parent, messageBroadcaster) {
        this.parent = parent
        this.messageBroadcaster = messageBroadcaster

        const template = document.querySelector('.text-input-template').content.cloneNode(true)

        this.element = template.querySelector('.text-input-widget')
        this.textbox = this.element.querySelector('.text-input-element')

        this.addListeners()

        this.hide()
        this.append()
    }

    hide() {
        this.element.classList.add('hidden')
    }
    show() {
        this.textbox.innerText = ''
        this.textbox.style.width = ''
        this.textbox.style.height = ''

        this.element.classList.remove('hidden')
    }
    focus() {
        this.textbox.focus()
    }
    append() {
        this.parent.canvasTransformContainer.append(this.element)
    }

    get currentFont() {
        return this.current.font
    }
    set currentFont(font) {
        this.current.font = font

        this.textbox.style.fontFamily = this.current.font

        this.messageBroadcaster.notify(
            this,
            new Event('textFontChanged', { font: this.current.font })
        )
    }

    get currentPosition() {
        return this.current.position
    }
    set currentPosition(position) {
        this.current.position = position
        this.element.style.transform = `translate(${this.current.position[0]}px, ${this.current.position[1]}px)`

        this.messageBroadcaster.notify(
            this,
            new Event('textPositionChanged', { size: this.current.position })
        )
    }

    get currentSize() {
        return this.current.size
    }
    set currentSize(size) {
        if (isNaN(parseInt(size))) {
            return this.currentSize = 18
        }

        size = clamp(size, this.minSize, this.maxSize)

        this.current.size = parseInt(size)

        this.textbox.style.fontSize = this.current.size + 'px'

        this.messageBroadcaster.notify(
            this,
            new Event('textSizeChanged', { size: this.current.size })
        )
    }

    get currentColor() {
        return this.current.color
    }
    set currentColor(color) {
        this.current.color = color

        this.textbox.style.color = rgbToHex(...this.current.color)

        this.messageBroadcaster.notify(
            this,
            new Event('textColorChanged', { color: this.current.color })
        )
    }

    extractLines() {
        if (this.textbox.innerText.trim() === '') return null

        const lines = []
        let currentLine = ''
        let currentTop = null

        function processTextNode(textNode) {
            const text = textNode.textContent
            const range = document.createRange()

            for (let i = 0; i < text.length; i++) {
                const char = text[i]

                if (char === '\n') {
                    lines.push(currentLine)
                    currentLine = ''
                    currentTop = null
                    continue
                }

                range.setStart(textNode, i)
                range.setEnd(textNode, i + 1)

                const rects = range.getClientRects()

                if (rects.length === 0) {
                    currentLine += char
                    continue
                }

                const top = Math.round(rects[0].top)

                if (currentTop !== null && top !== currentTop) {
                    lines.push(currentLine)
                    currentLine = char
                } else {
                    currentLine += char
                }

                currentTop = top
            }
        }

        function pushLine() {
            lines.push(currentLine)
            currentLine = ''
            currentTop = null
        }

        function walkNodes(element) {
            for (const child of element.childNodes) {
                if (child.nodeType === Node.TEXT_NODE) {
                    processTextNode(child)
                } else if (child.nodeName === 'BR') {
                    pushLine()
                } else if (child.nodeType === Node.ELEMENT_NODE) {
                    if (currentLine !== '' || currentTop !== null) {
                        pushLine()
                    }
                    walkNodes(child)
                    pushLine()
                }
            }
        }

        walkNodes(this.textbox)

        if (currentLine !== '' || lines.length === 0) {
            lines.push(currentLine)
        }

        return lines
    }

    get currentText() {
        return this.extractLines()
    }

    isDragging = false
    dragInfo = {
        dragStartX: null, 
        dragStartY: null,

        textStartX: null,
        textStartY: null,
    }

    startDrag(event) {
        this.isDragging = true

        const position = convertEventPositionToElementSpace(event, this.parent.canvas.canvas)
        const textPosition = this.currentPosition
        const info = this.dragInfo

        info.dragStartX = position.x 
        info.dragStartY = position.y
        info.textStartX = textPosition[0]
        info.textStartY = textPosition[1]
    }
    dragMoved(event) {
        const position = convertEventPositionToElementSpace(event, this.parent.canvas.canvas)
        const info = this.dragInfo
        const difference = {
            x: position.x - info.dragStartX,
            y: position.y - info.dragStartY,
        }
        const final = [
            info.textStartX + difference.x,
            info.textStartY + difference.y
        ]

        this.currentPosition = final
    }
    endDrag() {
        this.isDragging = false
        this.dragInfo = {
            dragStartX: null, 
            dragStartY: null,

            textStartX: null,
            textStartY: null,
        }
    }

    addListeners() {
        const dragHandle = this.element.querySelector('.drag-handle')        
        dragHandle.addEventListener('pointerdown', (event) => {
            event.preventDefault()
            this.startDrag(event)
        })
        window.addEventListener('pointermove', (event) => {
            if (this.isDragging) {
                event.preventDefault()
                this.dragMoved(event)
            }
        })
        window.addEventListener('pointerup', (event) => {
            if (this.isDragging) {
                event.preventDefault()
                this.endDrag()                
            }
        })

        this.element.querySelector('.floater.confirm').addEventListener('click', () => {
            console.log('confirmed')
            this.parent.finalizeTextInput()
        })
    }
}