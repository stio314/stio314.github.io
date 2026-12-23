import { PAINT_TOOL_NAMES } from './paint.js'
import { Event, MessageBroadcaster, MessageReceiver } from './message.js'
import { EventHandler } from './eventhandler.js'
import { hexToRgb, mobileDebugLog, rgbToHex } from './util.js'
import { ColorWheel } from './colorwheel.js'

function setHoldEventRepeating(element, params, fn) {
    let timeout = null
    let interval = null

    element.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        
        timeout = setTimeout(() => {
            interval = setInterval(fn, params.repeatInterval)
        }, params.delay)
    })

    element.addEventListener('pointerup', (e) => {
        e.preventDefault()

        clearTimeout(timeout)
        clearInterval(interval)
    })
    element.addEventListener('pointerleave', () => {
        clearTimeout(timeout)
        clearInterval(interval)
    })

    element.addEventListener('contextmenu', (e) => {
        e.preventDefault()
    })
}

class Tooltip {
    constructor(element) {
        this.element = element
        this.timeout = null
    }

    update() {
        console.log('generic tooltip update')
    }    

    popup() {
        this.element.classList.remove('hidden')

        if (this.timeout) clearTimeout(this.timeout)
        this.timeout = setTimeout(() => {
            this.element.classList.add('hidden')
        }, 500)
    }

    show() {
        if (this.timeout) clearTimeout(this.timeout)
        this.element.classList.remove('hidden')
    }

    hide() {
        if (this.timeout) clearTimeout(this.timeout)
        this.element.classList.add('hidden')
    }
}

class BrushSizeDisplay extends Tooltip {
    constructor(element, sliderWidth, sliderMinValue, sliderMaxValue) {
        super(element)

        this.sliderWidth = sliderWidth
        this.sliderMinValue = sliderMinValue
        this.sliderMaxValue = sliderMaxValue
    }

    update(brushSize) {
        let position = (brushSize - this.sliderMinValue) / (this.sliderMaxValue - this.sliderMinValue)
        let translate = (position * (this.sliderWidth - 16)) + 8 // sure
        
        this.element.innerText = brushSize + 'px'
        this.element.style.transform = `translateX(calc(-50% + ${Math.floor(translate)}px))`

        this.popup()
    }
}

class ToolDisplay extends Tooltip {
    constructor(element) {
        super(element)
    }

    update(tool, element) {
        const translateX = element.offsetLeft + element.offsetWidth / 2
        const translateY = element.offsetTop + element.offsetHeight / 2
        
        this.element.innerText = PAINT_TOOL_NAMES[tool]
        this.element.style.transform = `translateX(calc(-50% + ${Math.floor(translateX)}px)) translateY(calc(-50% + ${Math.floor(translateY)}px))`
    }
}

class ToolboxKeyboardHandler {
    constructor(messageBroadcaster) {
        this.ctrlDown = false
        this.shiftDown = false

        this.messageBroadcaster = messageBroadcaster
        this.isInputtingText = false

        window.addEventListener('keydown', (e) => this.handleKeyDown(e))
        window.addEventListener('keyup', (e) => this.handleKeyUp(e))
    }

    reservedKeys = ['Control', 'Shift', 'b', 'f', 'e', 'r', 'i', '[', ']', 'x', 'z', 'y', 'Z', 't', '=', '-']
    reservedCodes = ['KeyB', 'KeyF', 'KeyR', 'KeyI', 'BracketLeft', 'BracketRight', 'KeyX', 'KeyZ', 'KeyY', 'Equal', 'Minus']

    handlerBypassClasses = ['submission-text', 'text-input-element', 'block-shortcuts']

    handleKeyDown(event) {
        // if (event.code != 'Tab' && event.code != 'Enter') event.preventDefault()
        // console.log(document.activeElement)
        for (let className of this.handlerBypassClasses) {
            if (document.activeElement.classList.contains(className)) return
        }
        if (this.reservedCodes.includes(event.code) || this.reservedKeys.includes(event.key)) event.preventDefault()

        // console.log(event.key)

        if (event.key === 'Control') this.ctrlDown = true
        if (event.key === 'Shift') this.shiftDown = true

        if (event.key === 'b')  
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'brush' }))
        if (event.key === 'f')
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'fill' }))
        if (event.key === 'e')
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'eraser' }))
        if (event.key === 'r')
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'replace' }))
        if (event.key === 'i')
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'colorpicker' }))
        if (event.key === 't')
            this.messageBroadcaster.notify(this, new Event('userChangedTool', { tool: 'text' }))

        if (event.key === '[')             
            this.messageBroadcaster.notify(this, new Event('userRequestedBrushSizeSubtract', {}))
        if (event.key === ']')
            this.messageBroadcaster.notify(this, new Event('userRequestedBrushSizeAdd', {}))

        if (event.key === 'x')
            this.messageBroadcaster.notify(this, new Event('userRequestedSwapColors', {}))

        if (event.key === 'z' && this.ctrlDown)
            this.messageBroadcaster.notify(this, new Event('userRequestedUndo', {}))
        if (
            event.key === 'y' && this.ctrlDown ||
            event.key === 'Z' && this.ctrlDown
        ) 
            this.messageBroadcaster.notify(this, new Event('userRequestedRedo', {}))

        if (event.key === '=')
            this.messageBroadcaster.notify(this, new Event('userRequestedZoomIn', {}))  
        if (event.key === '-')
            this.messageBroadcaster.notify(this, new Event('userRequestedZoomOut', {}))                
    }
    handleKeyUp(event) {
        if (this.reservedCodes.includes(event.code) || this.reservedKeys.includes(event.key)) event.preventDefault()

        if (event.key === 'Control') this.ctrlDown = false
        if (event.key === 'Shift') this.shiftDown = false
    }
}

export class Toolbox {
    elements = {}

    sizingEnabled = true

    addEventHandlers() {
        this.eventHandler.add('toolChanged', (_, event) => {
            const selectedToolElement = this.elements.tools[event.args.tool]
            if (!selectedToolElement) return

            for (let tool in this.elements.tools) {
                this.elements.tools[tool].classList.remove('active')
            }
            
            selectedToolElement.classList.add('active')

            this.elements.toolDisplay.update(event.args.tool, this.elements.tools[event.args.tool])
            this.elements.toolDisplay.popup()
        })

        this.eventHandler.add('brushSizeChanged', (_, event) => {
            this.elements.brushSize.value = event.args.brushSize
            this.elements.brushSizeDisplay.update(event.args.brushSize)
        })

        this.eventHandler.add('primaryColorChanged', (_, event) => {
            this.elements.primaryColorDisplay.style.backgroundColor = rgbToHex(...event.args.color)
            // this.elements.primaryColorInput.value = rgbToHex(...event.args.color)
        })
        this.eventHandler.add('secondaryColorChanged', (_, event) => {
            this.elements.secondaryColorDisplay.style.backgroundColor = rgbToHex(...event.args.color)
            // this.elements.secondaryColorInput.value = rgbToHex(...event.args.color)
        })

        this.eventHandler.add('showColorWheelFromPrimary', (_, event) => {
            this.colorWheel.currentWheelDestination = 'PRIMARY'
            this.colorWheel.setCurrentColorFromRGBSilent(...event.args.color)
            this.colorWheel.show()
        })
        this.eventHandler.add('showColorWheelFromSecondary', (_, event) => {
            this.colorWheel.currentWheelDestination = 'SECONDARY'
            this.colorWheel.setCurrentColorFromRGBSilent(...event.args.color)
            this.colorWheel.show()
        })

        this.eventHandler.add('startTextInput', (_, event) => {
            console.log('toolbox start input')
            this.elements.textSettings.classList.remove('hidden')
            this.keyboardHandler.isInputtingText = true
        })
        this.eventHandler.add('finalizeTextInput', (_, event) => {
            console.log('toolbox finalize input')
            this.elements.textSettings.classList.add('hidden')
            this.keyboardHandler.isInputtingText = false
        })

        this.eventHandler.add('textFontChanged', (_, event) => {
            this.elements.textFont.value = event.args.font
        })
        this.eventHandler.add('textSizeChanged', (_, event) => {
            this.elements.textSize.value = event.args.size
        })

        this.eventHandler.add('disableSizing', () => {
            this.disableSizing()
        })
        this.eventHandler.add('enableSizing', () => {
            this.enableSizing()
        })
    }

    sizingElements = []
    enableSizing() {
        this.sizingEnabled = true

        for (let el of this.sizingElements) {
            el.removeAttribute('disabled')
        }
    }
    disableSizing() {
        this.sizingEnabled = false

        for (let el of this.sizingElements) {
            el.setAttribute('disabled', 'disabled')
        }
    }

    constructor(elements) {
        this.elements.fullscreen = elements.fullscreen

        this.elements.tools = elements.tools // object: { <toolname>: <element> }
        this.elements.toolDisplay = new ToolDisplay(elements.toolDisplay)

        this.elements.brushSize = elements.brushSize // brush size slider
        this.elements.brushSizeDisplay = new BrushSizeDisplay(
            elements.brushSizeDisplay, 
            elements.brushSize.getBoundingClientRect().width,
            parseInt(elements.brushSize.getAttribute('min')),
            parseInt(elements.brushSize.getAttribute('max')),
        )
        this.elements.brushSmall = elements.brushSmall // brush size small button
        this.elements.brushMedium = elements.brushMedium // brush size medium button
        this.elements.brushLarge = elements.brushLarge // brush size large button
        this.elements.brushSubtract = elements.brushSubtract
        this.elements.brushAdd = elements.brushAdd

        this.sizingElements = [this.elements.brushSize, this.elements.brushSmall, this.elements.brushMedium, this.elements.brushLarge, this.elements.brushSubtract, this.elements.brushAdd]

        this.elements.undo = elements.undo // undo button
        this.elements.redo = elements.redo // redo button
        this.elements.zoomOut = elements.zoomOut // reset transform button
        this.elements.zoomIn = elements.zoomIn // reset transform button
        this.elements.resetTransform = elements.resetTransform // reset transform button

        this.elements.primaryColorDisplay = elements.primaryColorDisplay // primary color visual display
        this.elements.secondaryColorDisplay = elements.secondaryColorDisplay // secondary color visual display
        // this.elements.primaryColorInput = elements.primaryColorInput // primary color input
        // this.elements.secondaryColorInput = elements.secondaryColorInput // secondary color input
        this.elements.swapColors = elements.swapColors // color swap button

        this.elements.textSettings = elements.textSettings
        this.elements.textFont = elements.textFont
        this.elements.textSize = elements.textSize

        this.eventHandler = new EventHandler(this, 'Toolbox')
        this.addEventHandlers()

        this.messageBroadcaster = new MessageBroadcaster(this)
        this.messageReceiver = new MessageReceiver(this)

        this.keyboardHandler = new ToolboxKeyboardHandler(this.messageBroadcaster)        
        this.colorWheel = new ColorWheel(elements.colorWheel, elements.colorWheelInteractionBlock, this.messageBroadcaster)

        this.setupUserInteractions()
    }

    setupFullscreenUserInteractions() {
        this.elements.fullscreen.addEventListener('click', () => {
            if (document.fullscreenElement) {
                document.exitFullscreen()
                this.elements.fullscreen.classList.remove('active')
            } else {
                document.documentElement.requestFullscreen()
                this.elements.fullscreen.classList.add('active')
            }
        })
    }

    setupToolUserInteractions() {
        for (let tool in this.elements.tools) {
            let toolElement = this.elements.tools[tool]

            toolElement.addEventListener('click', () => {
                this.messageBroadcaster.notify(
                    this, 
                    new Event('userChangedTool', { tool: tool })
                )
            })

            toolElement.addEventListener('pointerenter', () => {
                this.elements.toolDisplay.update(tool, toolElement)
                this.elements.toolDisplay.show()
            })
            toolElement.addEventListener('pointerleave', () => {
                this.elements.toolDisplay.hide()
            })
        }
    }

    setupBrushSizeUserInteractions() {
        // slider
        this.elements.brushSize.addEventListener('input', () => {
            this.messageBroadcaster.notify(
                this, 
                new Event('userChangedBrushSize', { brushSize: parseInt(this.elements.brushSize.value) })
            )
        })

        // small preset
        this.elements.brushSmall.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userChangedBrushSize', { brushSize: 1 })
            )
        })

        // medium preset
        this.elements.brushMedium.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userChangedBrushSize', { brushSize: 15 })
            )
        })

        // large preset
        this.elements.brushLarge.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userChangedBrushSize', { brushSize: 50 })
            )
        })

        this.elements.brushSubtract.addEventListener('pointerdown', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedBrushSizeSubtract', {})
            )
        })
        setHoldEventRepeating(
            this.elements.brushSubtract, 
            { delay: 500, repeatInterval: 25 },
            () => {
                this.messageBroadcaster.notify(
                    this,
                    new Event('userRequestedBrushSizeSubtract', {})
                )
            }
        )

        this.elements.brushAdd.addEventListener('pointerdown', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedBrushSizeAdd', {})
            )
        })
        setHoldEventRepeating(
            this.elements.brushAdd, 
            { delay: 500, repeatInterval: 25 },
            () => {
                this.messageBroadcaster.notify(
                    this,
                    new Event('userRequestedBrushSizeAdd', {})
                )
            }
        )
    }

    setupEditUserInteractions() {
        this.elements.undo.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedUndo', {})
            )
        })
        this.elements.redo.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedRedo', {})
            )
        })

        this.elements.zoomIn.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this, 
                new Event('userRequestedZoomIn', { fromCenter: true })
            )              
        })
        this.elements.zoomOut.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this, 
                new Event('userRequestedZoomOut', { fromCenter: true })
            )              
        })

        this.elements.resetTransform.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedResetTransform', {})
            )            
        })
    }

    setupColorUserInteractions() {
        // this.elements.primaryColorDisplay.addEventListener('click', () => {
        //     this.elements.primaryColorInput.click()
        //     this.elements.primaryColorInput.focus()
        // })
        // this.elements.secondaryColorDisplay.addEventListener('click', () => {
        //     this.elements.secondaryColorInput.click()
        //     this.elements.secondaryColorInput.focus()
        // })

        this.elements.primaryColorDisplay.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('requestShowColorWheelFromPrimary', {})
            )
        })
        this.elements.secondaryColorDisplay.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('requestShowColorWheelFromSecondary', {})
            )
        })

        // this.elements.primaryColorInput.addEventListener('input', () => {
        //     this.messageBroadcaster.notify(
        //         this,
        //         new Event('userChangedPrimaryColor', { color: hexToRgb(this.elements.primaryColorInput.value) })
        //     )
        // })
        // this.elements.secondaryColorInput.addEventListener('input', () => {
        //     this.messageBroadcaster.notify(
        //         this,
        //         new Event('userChangedSecondaryColor', { color: hexToRgb(this.elements.secondaryColorInput.value) })
        //     )
        // })

        this.elements.swapColors.addEventListener('click', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userRequestedSwapColors', {})
            )
        })

        // const colorInputs = [this.elements.primaryColorInput, this.elements.secondaryColorInput]
        // colorInputs.forEach((el) => {
        //     el.addEventListener('focus', () => {
        //         this.messageBroadcaster.notify(
        //             this,
        //             new Event('colorInputFocused', {})
        //         )
        //         mobileDebugLog('focused color input')
        //     })
        //     el.addEventListener('blur', () => {
        //         this.messageBroadcaster.notify(
        //             this,
        //             new Event('colorInputBlurred', {})
        //         )
        //         mobileDebugLog('blurred color input')
        //     })
        // })
    }

    setupFontUserInteractions() {
        this.elements.textFont.addEventListener('change', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userChangedTextFont', { font: this.elements.textFont.value })
            )
        })
        this.elements.textSize.addEventListener('change', () => {
            this.messageBroadcaster.notify(
                this,
                new Event('userChangedTextSize', { size: parseInt(this.elements.textSize.value) })
            )
        })
    }

    setupUserInteractions() {
        this.setupFullscreenUserInteractions()
        this.setupToolUserInteractions()
        this.setupBrushSizeUserInteractions()
        this.setupEditUserInteractions()
        this.setupColorUserInteractions()
        this.setupFontUserInteractions()
    }
}