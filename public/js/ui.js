// Small progressive enhancements shared by every page (all optional: pages work without JS).
(() => {
    // Close buttons of the flash messages.
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-dismiss]');
        if (btn) btn.closest('.alert')?.remove();
    });

    // Show / hide a password field: <button data-password-toggle="field-id">.
    for (const btn of document.querySelectorAll('[data-password-toggle]')) {
        const input = document.getElementById(btn.dataset.passwordToggle);
        if (!input) continue;
        btn.hidden = false;
        btn.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            const label = show ? 'Masquer le mot de passe' : 'Afficher le mot de passe';
            btn.setAttribute('aria-label', label);
            btn.title = label;
            btn.setAttribute('aria-pressed', String(show));
            btn.querySelector('i')?.classList.replace(show ? 'bx-show' : 'bx-hide', show ? 'bx-hide' : 'bx-show');
        });
    }

    // Fields shown only for one value of a select: <div data-show-if="type=Patient">.
    for (const block of document.querySelectorAll('[data-show-if]')) {
        const [name, expected] = block.dataset.showIf.split('=');
        const select = document.querySelector(`[name="${name}"]`);
        if (!select) continue;
        const sync = () => {
            const visible = select.value === expected;
            block.hidden = !visible;
            for (const el of block.querySelectorAll('select, input')) el.disabled = !visible;
        };
        select.addEventListener('change', sync);
        sync();
    }

    // Instant filter of items already on the page: <input data-filter=".contact">.
    for (const input of document.querySelectorAll('[data-filter]')) {
        const items = [...document.querySelectorAll(input.dataset.filter)];
        const empty = document.getElementById(input.dataset.filterEmpty || '');
        input.addEventListener('input', () => {
            const value = input.value.trim().toLowerCase();
            let shown = 0;
            for (const item of items) {
                const match = !value || item.textContent.toLowerCase().includes(value);
                item.hidden = !match;
                if (match) shown += 1;
            }
            if (empty) empty.hidden = shown > 0;
        });
    }
})();
