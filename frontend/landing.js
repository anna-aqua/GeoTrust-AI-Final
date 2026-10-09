// Progressive enhancement for the landing navigation only.
(() => {
    const home = document.querySelector('.gt-home');
    const button = home?.querySelector('.gth-menu-toggle');
    const menu = home?.querySelector('.gth-nav-links');
    const nav = home?.querySelector('.gth-nav');
    if (!home || !button || !menu || !nav) return;

    const setOpen = (open) => {
        home.classList.toggle('gth-menu-open', open);
        button.setAttribute('aria-expanded', String(open));
        button.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    };

    button.hidden = false;
    home.classList.add('gth-menu-ready');
    button.addEventListener('click', () => setOpen(button.getAttribute('aria-expanded') !== 'true'));
    menu.addEventListener('click', (event) => {
        if (event.target.closest('a')) {
            const target = document.querySelector(event.target.closest('a').getAttribute('href'));
            setOpen(false);
            // Keep keyboard focus with the destination when the mobile menu closes.
            if (window.matchMedia('(max-width: 760px)').matches && target) {
                target.setAttribute('tabindex', '-1');
                target.focus({ preventScroll: true });
            }
        }
    });
    document.addEventListener('click', (event) => {
        if (!nav.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
            setOpen(false);
            button.focus();
        }
    });
    window.matchMedia('(max-width: 760px)').addEventListener('change', () => setOpen(false));
})();
