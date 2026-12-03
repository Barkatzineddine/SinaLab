// Runs in <head> before the first paint: restores the sidebar state chosen on a previous
// page, so the layout does not jump. Kept tiny on purpose (loaded without defer).
try {
    if (localStorage.getItem('sinalab.nav') === 'collapsed') document.documentElement.classList.add('nav-collapsed');
} catch { /* storage disabled: keep the expanded sidebar */ }
