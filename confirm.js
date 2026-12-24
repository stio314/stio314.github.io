const confirmTemplate = document.querySelector('.confirm-template').content

export function confirmChoice(message, confirmFn, cancelFn) {
    const confirmDialog = confirmTemplate.cloneNode(true).querySelector('.confirm-modal')

    confirmDialog.querySelector('.confirm-message').innerHTML = message

    confirmDialog.querySelector('.confirm-button-yes').addEventListener('click', () => {
        confirmFn()
        confirmDialog.remove()
    })
    confirmDialog.querySelector('.confirm-button-no').addEventListener('click', () => {
        if (cancelFn) cancelFn()
        confirmDialog.remove()
    })

    document.querySelector('main').append(confirmDialog)
}