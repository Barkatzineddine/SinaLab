// Sidebar: collapse/expand on desktop (remembered), off-canvas drawer on mobile.
(() => {
    const root = document.documentElement;
    const sidebar = document.getElementById('sidebar');
    const collapseBtn = document.getElementById('nav-collapse');
    const openBtn = document.getElementById('nav-open');
    if (!sidebar) return;

    const mobile = window.matchMedia('(max-width: 920px)');

    function syncCollapse() {
        const collapsed = root.classList.contains('nav-collapsed');
        if (!collapseBtn) return;
        const label = collapsed ? 'Déplier le menu' : 'Réduire le menu';
        collapseBtn.setAttribute('aria-expanded', String(!collapsed));
        collapseBtn.setAttribute('aria-label', label);
        collapseBtn.title = label;
    }

    collapseBtn?.addEventListener('click', () => {
        const collapsed = root.classList.toggle('nav-collapsed');
        try { localStorage.setItem('sinalab.nav', collapsed ? 'collapsed' : 'expanded'); } catch { /* ignore */ }
        syncCollapse();
    });
    syncCollapse();

    // Mobile drawer
    function setOpen(open) {
        root.classList.toggle('nav-open', open);
        openBtn?.setAttribute('aria-expanded', String(open));
        openBtn?.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
        // preventScroll: the drawer is still sliding in, scrolling to it would shift the page.
        if (open) sidebar.querySelector('.nav-link.is-active, .nav-link')?.focus({ preventScroll: true });
        else openBtn?.focus({ preventScroll: true });
    }

    openBtn?.addEventListener('click', () => setOpen(!root.classList.contains('nav-open')));
    for (const el of document.querySelectorAll('[data-nav-close]')) {
        el.addEventListener('click', () => setOpen(false));
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && root.classList.contains('nav-open')) setOpen(false);
    });
    // Leaving the mobile width closes the drawer.
    mobile.addEventListener('change', (e) => {
        if (!e.matches && root.classList.contains('nav-open')) {
            root.classList.remove('nav-open');
            openBtn?.setAttribute('aria-expanded', 'false');
        }
    });
})();
