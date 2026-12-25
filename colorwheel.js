import { clamp, unlerp } from './util.js'
import { Event } from './message.js'

function HSVtoRGB(h, s, v) {
    var r, g, b, i, f, p, q, t
    if (arguments.length === 1) {
        s = h.s, v = h.v, h = h.h
    }
    
    h /= 360
    s /= 100
    v /= 100

    i = Math.floor(h * 6)
    f = h * 6 - i
    p = v * (1 - s)
    q = v * (1 - f * s)
    t = v * (1 - (1 - f) * s)
    switch (i % 6) {
        case 0: r = v, g = t, b = p; break;
        case 1: r = q, g = v, b = p; break;
        case 2: r = p, g = v, b = t; break;
        case 3: r = p, g = q, b = v; break;
        case 4: r = t, g = p, b = v; break;
        case 5: r = v, g = p, b = q; break;
    }
    return [
        Math.floor(r * 255),
        Math.floor(g * 255),
        Math.floor(b * 255)
    ]
}
function RGBtoHSV(r, g, b) {
    if (arguments.length === 1) {
        g = r.g, b = r.b, r = r.r
    }
    var max = Math.max(r, g, b), min = Math.min(r, g, b),
        d = max - min,
        h,
        s = (max === 0 ? 0 : d / max),
        v = max / 255

    switch (max) {
        case min: h = 0; break;
        case r: h = (g - b) + d * (g < b ? 6 : 0); h /= 6 * d; break;
        case g: h = (b - r) + d * 2; h /= 6 * d; break;
        case b: h = (r - g) + d * 4; h /= 6 * d; break;
    }

    return {
        h: h * 360,
        s: s * 100,
        v: v * 100
    }
}

function convertEventPositionToElementSpace(event, element, width, height) {
    let rect = element.getBoundingClientRect()

    // console.log(rect.x, rect.y, rect.width, rect.height)
    // console.log(event.clientX, event.clientY)

    let x = unlerp(rect.x, rect.x + rect.width, event.clientX) * width
    let y = unlerp(rect.y, rect.y + rect.height, event.clientY) * height

    return { x: Math.floor(x), y: Math.floor(y) }
}

export const WHEEL_DESTINATIONS = {
    PRIMARY: 'PRIMARY',
    SECONDARY: 'SECONDARY'
}

export const WHEEL_VALUE_DISPLAY_MODES = {
    HSV: 'HSV',
}

class ColorSwatch {
    constructor(hsv, palette) {
        this.palette = palette

        this.node = document.createElement('div')
        this.node.classList.add('palette-swatch')

        this.setColor(hsv)
        this.setupUserInteractions(this.node)
    }

    setupUserInteractions(node) {
        node.addEventListener('click', () => {
            this.palette.selectSwatch(this)
        })
    }

    setColor(hsv) {
        const { h, s, v } = hsv
        const [r, g, b] = HSVtoRGB(h, s, v)

        this.color = { ...hsv }
        this.node.style.backgroundColor = `rgb(${r}, ${g}, ${b})`
    }
}

class ColorPalette {
    swatches = []
    selectedSwatch = null

    constructor(element, buttons, wheel) {
        this.element = element
        this.buttons = buttons
        this.wheel = wheel

        this.addSwatchButton = this.element.querySelector('.palette-add')
        this.addSwatchButton.addEventListener('click', () => {
            this.addCurrentColorToPalette()
        })

        this.replaceSwatchButton = this.buttons.querySelector('.palette-replace')
        this.replaceSwatchButton.addEventListener('click', () => {
            if (this.selectedSwatch) this.replaceSwatch(this.selectedSwatch)
        })

        this.deleteSwatchButton = this.buttons.querySelector('.palette-delete')
        this.deleteSwatchButton.addEventListener('click', () => {
            if (this.selectedSwatch) this.deleteSwatch(this.selectedSwatch)
        })

        this.loadPaletteFromLocalStorage()
    }

    enableButtons() {
        for (let el of this.buttons.children) {
            el.removeAttribute('disabled')
        }
    }
    disableButtons() {
        for (let el of this.buttons.children) {
            el.setAttribute('disabled', 'disabled')
        }
    }

    getNearestSwatch(swatch) {
        const index = this.swatches.indexOf(swatch)
        if (index === -1) return null

        return this.swatches[index + 1] || this.swatches[index - 1] || null
    }

    selectSwatch(swatch) {
        if (this.selectedSwatch) this.deselectCurrentSwatch()

        swatch.node.classList.add('selected')
        this.selectedSwatch = swatch
        this.wheel.currentColor = this.selectedSwatch.color

        this.enableButtons()
    }
    deselectCurrentSwatch() {
        if (!this.selectedSwatch) return

        const selectedNode = this.selectedSwatch.node
        selectedNode.classList.remove('selected')
        this.selectedSwatch = null

        this.disableButtons()
    }

    addSwatch(hsv, silent) {
        const swatch = new ColorSwatch(hsv, this)

        this.swatches.unshift(swatch)
        this.addSwatchButton.after(swatch.node)

        if (!silent) this.savePaletteToLocalStorage()

        return swatch
    }

    deleteSwatch(swatch) {
        if (this.swatches.indexOf(swatch) === -1) return

        const nextToSelect = this.getNearestSwatch(swatch)
        
        if (this.selectedSwatch) this.deselectCurrentSwatch()
        this.swatches.splice(this.swatches.indexOf(swatch), 1)
        swatch.node.remove()

        if (nextToSelect) this.selectSwatch(nextToSelect)

        this.savePaletteToLocalStorage()
    }

    replaceSwatch(swatch) {
        swatch.setColor(this.wheel.currentColor)

        this.savePaletteToLocalStorage()
    }

    addCurrentColorToPalette() {
        const swatch = this.addSwatch(this.wheel.currentColor)        
        this.selectSwatch(swatch)
    }

    savePaletteToLocalStorage() {
        const paletteString = JSON.stringify(
            this.swatches.map((swatch) => swatch.color)
        )

        localStorage.setItem('color-palette', paletteString)
        // localStorage.setItem('color-palette', '[{"h": 10, "s": 20, "v": 30}, {"h": 10, "s": 20, "v": 30}, {"t": "wow"}]')
    }
    loadPaletteFromLocalStorage() {
        function malformed(message) {
            console.warn(`malformed palette data, resetting\n${message}`)
            localStorage.removeItem('color-palette')
        }

        const savedPaletteString = localStorage.getItem('color-palette')
        if (savedPaletteString === null) return

        try {
            const savedPalette = JSON.parse(savedPaletteString)

            if (!Array.isArray(savedPalette)) {                
                return malformed('palette data is not an array')
            }

            // validate
            for (let i = savedPalette.length - 1; i >= 0; i--) {
                const color = savedPalette[i]
                if (typeof color === 'object' && !Array.isArray(color) && color !== null) {
                    if (!(Number.isFinite(color.h) && color.h >= 0 && color.h <= 360)) return malformed('hue is not a valid number')
                    if (!(Number.isFinite(color.s) && color.s >= 0 && color.s <= 100)) return malformed('saturation is not a valid number')
                    if (!(Number.isFinite(color.v) && color.v >= 0 && color.v <= 100)) return malformed('value is not a valid number')
                } else {
                    return malformed(`current color ${color} is not an object`)
                }
            }

            // add once validated
            for (let i = savedPalette.length - 1; i >= 0; i--) {
                const color = savedPalette[i]   
                this.addSwatch(color, true)
            }
        } catch (err) {
            malformed(err)
            return
        }
    }
}

export class ColorWheel {
    ringInteracting = false
    boxInteracting = false

    ringThickness = 20
    current = {
        color: { h: 0, s: 0, v: 0 },
        wheelDestination: WHEEL_DESTINATIONS.PRIMARY,
        valueDisplayMode: 'HSV',
    }

    valueDisplayElements = {
        hsv: null,
    }

    constructor(element, interactionBlock, messageBroadcaster) {
        this.element = element
        this.messageBroadcaster = messageBroadcaster
        this.interactionBlock = interactionBlock

        this.ring = this.element.querySelector('.color-wheel-ring')
        this.box = this.element.querySelector('.color-wheel-box')

        this.ringReticle = this.element.querySelector('.color-wheel-reticle.ring')
        this.boxReticle = this.element.querySelector('.color-wheel-reticle.box')

        this.ringSize = parseInt(window.getComputedStyle(this.element).getPropertyValue('--ring-size').split('px')[0])
        this.boxSize = parseInt(window.getComputedStyle(this.element).getPropertyValue('--box-size').split('px')[0])

        this.ringCtx = this.ring.getContext('2d')
        this.boxCtx = this.box.getContext('2d')

        this.palette = new ColorPalette(this.element.querySelector('.color-wheel-palette'), this.element.querySelector('.palette-buttons'), this)

        this.valueDisplayElements.hsv = {
            h: this.element.querySelector('#hsv-value-h'), 
            s: this.element.querySelector('#hsv-value-s'), 
            v: this.element.querySelector('#hsv-value-v'),
        }

        this.setupCanvasSizes()
        this.drawRing()
        this.addEventListeners()
    }

    setupCanvasSizes() {
        this.ring.width = this.ringSize
        this.ring.height = this.ringSize

        this.box.width = this.boxSize
        this.box.height = this.boxSize
    }

    positionRingReticle(position) {
        const x = `calc(-50% + ${position.x}px + 0.5px)`
        const y = `calc(-50% + ${position.y}px + 0.5px)`

        this.ringReticle.style.transform = `translate(${x}, ${y})`
    }
    positionBoxReticle(position) {
        const x = `calc(-50% + ${this.ringSize / 2 - this.boxSize / 2}px + ${position.x}px + 1px)`
        const y = `calc(-50% + ${this.ringSize / 2 - this.boxSize / 2}px + ${position.y}px + 1px)`

        this.boxReticle.style.transform = `translate(${x}, ${y})`
    }

    drawRing() {
        const ctx = this.ringCtx
        const size = this.ringSize

        // fill
        const hueGradient = ctx.createConicGradient(0, size / 2, size / 2)
        const steps = 360
        for (let i = 0; i < steps; i++) {
            const step = i / (steps - 1)
            const hue = i * 360 / (steps - 1)

            hueGradient.addColorStop(step, `hsl(${hue} 100% 50%)`)
        }

        ctx.fillStyle = hueGradient
        ctx.fillRect(0, 0, size, size)

        // ring
        ctx.lineWidth = this.ringThickness

        ctx.globalCompositeOperation = 'destination-in'

        ctx.beginPath()
        ctx.arc(size / 2, size / 2, size / 2 - this.ringThickness / 2, 0, Math.PI * 2, false)
        ctx.stroke()
    }
    drawBox(hue) {
        // base fill
        const ctx = this.boxCtx
        const size = this.boxSize

        ctx.fillStyle = `hsl(${hue} 100% 50%)`
        ctx.fillRect(0, 0, size, size)

        // saturation
        const saturation = ctx.createLinearGradient(0, 0, size, 0)
        saturation.addColorStop(0, `rgba(255, 255, 255, 1)`)
        saturation.addColorStop(1, `rgba(255, 255, 255, 0)`)

        ctx.fillStyle = saturation
        ctx.fillRect(0, 0, size, size)

        // value
        const value = ctx.createLinearGradient(0, 0, 0, size)
        value.addColorStop(0, `rgba(0, 0, 0, 0)`)
        value.addColorStop(1, `rgba(0, 0, 0, 1)`)

        ctx.fillStyle = value
        ctx.fillRect(0, 0, size, size)
    }

    getAngleOnRing(position) {
        const center = this.ringSize / 2

        const { x, y } = position
        const dx = x - center
        const dy = y - center

        const radians = Math.atan2(dy, dx)

        let degrees = radians * (180 / Math.PI)
        if (degrees < 0) degrees += 360

        return { radians, degrees }
    }
    getPositionOnRingFromAngle(radians) {
        const center = this.ringSize / 2
        const radius = this.ringSize / 2 - this.ringThickness / 2

        return {
            x: center + radius * Math.cos(radians),
            y: center + radius * Math.sin(radians),
        }
    }

    getPositionOnBoxFromSaturationValue(s, v) {
        return { x: s / 100 * this.boxSize, y: (1 - v / 100) * this.boxSize }
    }

    updateColorWheel(hsv) {
        const { h, s, v } = hsv

        this.positionRingReticle(
            this.getPositionOnRingFromAngle(h * Math.PI / 180)
        )
        this.positionBoxReticle(
            this.getPositionOnBoxFromSaturationValue(s, v)
        )

        this.drawBox(h)
    }

    startRingInteraction(event) {
        const position = convertEventPositionToElementSpace(event, this.ring, this.ringSize, this.ringSize)
        
        const radius = this.ringSize / 2 - this.ringThickness / 2
        const boxCenter = this.ringSize / 2
        const hitboxThickness = this.ringThickness + 20
        const hitDist = Math.hypot(position.x - boxCenter, position.y - boxCenter)

        const hit = hitDist >= radius - hitboxThickness / 2 && hitDist <= radius + hitboxThickness / 2 

        if (hit) {
            event.preventDefault()

            this.ringInteracting = true
            this.handleRingInteraction(event)
        }
    }
    handleRingInteraction(event) {
        const position = convertEventPositionToElementSpace(event, this.ring, this.ringSize, this.ringSize)

        const { degrees } = this.getAngleOnRing(position)

        const changedColor = structuredClone(this.currentColor)
        changedColor.h = degrees

        this.currentColor = changedColor
    }
    endRingInteraction(event) {
        this.ringInteracting = false
    }

    startBoxInteraction(event) {
        this.boxInteracting = true
        this.handleBoxInteraction(event)
    }
    handleBoxInteraction(event) {
        let position = convertEventPositionToElementSpace(event, this.box, this.boxSize, this.boxSize)
        position = {
            x: clamp(position.x, 0, this.boxSize),
            y: clamp(position.y, 0, this.boxSize),
        }

        const s = position.x / this.boxSize * 100
        const v = (this.boxSize - position.y) / this.boxSize * 100

        const changedColor = structuredClone(this.currentColor)
        changedColor.s = s
        changedColor.v = v

        this.currentColor = changedColor
    }
    endBoxInteraction(event) {
        this.boxInteracting = false
    }

    updateValueDisplay(color) {
        const mode = this.currentValueDisplayMode
        switch (mode) {
            case 'HSV': {
                if (!this.valueDisplayElements.hsv) return

                const { h, s, v } = color
                const els = this.valueDisplayElements.hsv

                els.h.value = Math.floor(h)
                els.s.value = Math.floor(s)
                els.v.value = Math.floor(v)

                break
            }
        }
    }

    get currentColor() {
        return this.current.color
    }
    set currentColor(color) {
        if (isNaN(color.h)) color.h = 0
        if (isNaN(color.s)) color.s = 0
        if (isNaN(color.v)) color.v = 0

        color = {
            h: Math.floor(clamp(color.h, 0, 360)),
            s: Math.floor(clamp(color.s, 0, 100)),
            v: Math.floor(clamp(color.v, 0, 100)),
        }

        this.current.color = color
        // console.log(this.current.color)

        this.updateColorWheel(this.current.color)
        this.updateValueDisplay(this.current.color)

        this.messageBroadcaster.notify(
            this,
            new Event(
                this.currentWheelDestination === WHEEL_DESTINATIONS.PRIMARY ? 
                    'userChangedPrimaryColor' : 
                    'userChangedSecondaryColor',

                { color: HSVtoRGB(this.current.color) }
            )
        )
    }

    setCurrentColorFromRGBSilent(r, g, b) { // no broadcast
        this.current.color = RGBtoHSV(r, g, b)

        this.updateColorWheel(this.current.color)
        this.updateValueDisplay(this.current.color)
    }

    get currentWheelDestination() {
        return this.current.wheelDestination
    }
    set currentWheelDestination(which) {
        if (!(which in WHEEL_DESTINATIONS)) throw new Error(`invalid wheel destination "${which}"`)
        this.current.wheelDestination = WHEEL_DESTINATIONS[which]
    }

    get currentValueDisplayMode() {
        return this.current.valueDisplayMode
    }
    set currentValueDisplayMode(which) {
        if (!(which in WHEEL_VALUE_DISPLAY_MODES)) throw new Error(`invalid wheel value display mode "${which}"`)
        this.current.valueDisplayMode = WHEEL_VALUE_DISPLAY_MODES[which]
    }

    show() {
        this.element.classList.remove('hidden')
        this.interactionBlock.classList.remove('hidden')
        
        this.messageBroadcaster.notify(
            this,
            new Event('toolboxDisableKeyboardShortcuts')
        )
    }
    hide() {
        this.element.classList.add('hidden')
        this.interactionBlock.classList.add('hidden')
        this.palette.deselectCurrentSwatch()

        this.messageBroadcaster.notify(
            this,
            new Event('toolboxEnableKeyboardShortcuts')
        )
    }

    addEventListeners() {
        this.ring.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary) return
            
            this.startRingInteraction(event)
        })
        this.box.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary) return

            event.preventDefault()
            this.startBoxInteraction(event)
        })

        window.addEventListener('pointermove', (event) => {
            if (!event.isPrimary) return

            if (this.ringInteracting) {
                event.preventDefault()
                this.handleRingInteraction(event)
            } else if (this.boxInteracting) {
                event.preventDefault()
                this.handleBoxInteraction(event)
            }
        })

        const upEvents = ['pointerup', 'pointercancel']
        for (let event of upEvents) {
            window.addEventListener(event, (event) => {
                if (!event.isPrimary) return

                if (this.ringInteracting) {
                    event.preventDefault()
                    this.endRingInteraction(event)
                } else if (this.boxInteracting) {
                    event.preventDefault()
                    this.endBoxInteraction(event)
                }
            })
        }

        // add value stuff
        for (let [which, el] of Object.entries(this.valueDisplayElements.hsv)) {
            this.valueDisplayElements.hsv[which].addEventListener('change', () => {
                const value = parseInt(el.value)

                const changedColor = structuredClone(this.currentColor)
                changedColor[which] = value

                this.currentColor = changedColor
            })
            
            // this.valueDisplayElements.hsv.h.addEventListener('change', () => {
            //     console.log(this.valueDisplayElements.hsv.h.value)
            // })
        }

        this.interactionBlock.addEventListener('click', () => {
            this.hide()
        })
    }
}