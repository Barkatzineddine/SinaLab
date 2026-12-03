// Conversation page: open at the latest message, Enter sends, Shift+Enter adds a line,
// the text area grows with its content.
(() => {
    const list = document.getElementById('chat');
    const form = document.querySelector('.chat__form');
    const input = document.getElementById('message');
    if (!list || !form || !input) return;

    list.style.scrollBehavior = 'auto';
    list.scrollTop = list.scrollHeight;
    list.style.scrollBehavior = '';

    const grow = () => {
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    };
    input.addEventListener('input', grow);

    let sending = false;
    input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        if (!input.value.trim() || sending) return;
        sending = true;
        form.requestSubmit();
    });
    form.addEventListener('submit', (e) => {
        if (!input.value.trim()) {
            e.preventDefault();
            sending = false;
            return;
        }
        form.querySelector('button[type="submit"]')?.setAttribute('disabled', '');
    });
    input.focus({ preventScroll: true });
})();
