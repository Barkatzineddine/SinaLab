// Confirmation before destructive actions: <form data-confirm="Question ?" data-confirm-action="Supprimer">.
// Shows an accessible <dialog>; falls back to window.confirm() where <dialog> is missing.
(() => {
    let dialog;

    function buildDialog() {
        dialog = document.createElement('dialog');
        dialog.className = 'dialog';
        dialog.setAttribute('aria-labelledby', 'confirm-title');
        dialog.setAttribute('aria-describedby', 'confirm-text');
        dialog.innerHTML = `
            <form method="dialog">
              <div class="dialog__body">
                <span class="dialog__icon" aria-hidden="true"><i class="bx bx-error"></i></span>
                <div>
                  <h2 id="confirm-title">Confirmer l’action</h2>
                  <p id="confirm-text"></p>
                </div>
              </div>
              <div class="dialog__actions">
                <button type="submit" value="cancel" class="btn btn--secondary">Annuler</button>
                <button type="submit" value="ok" class="btn btn--danger" data-confirm-ok>Confirmer</button>
              </div>
            </form>`;
        document.body.appendChild(dialog);
        return dialog;
    }

    function ask(message, actionLabel) {
        if (typeof HTMLDialogElement !== 'function') return Promise.resolve(window.confirm(message));
        const d = dialog || buildDialog();
        d.querySelector('#confirm-text').textContent = message;
        d.querySelector('[data-confirm-ok]').textContent = actionLabel || 'Confirmer';
        d.returnValue = '';
        d.showModal();
        d.querySelector('[value="cancel"]').focus();
        return new Promise((resolve) => {
            d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
        });
    }

    document.addEventListener('submit', async (e) => {
        const form = e.target;
        const message = form.dataset?.confirm;
        if (!message || form.dataset.confirmed === '1') return;
        e.preventDefault();
        if (await ask(message, form.dataset.confirmAction)) {
            form.dataset.confirmed = '1';
            form.submit();
        }
    });
})();
