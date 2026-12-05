/* Navigation state helper for the cinematic layout. */
(() => {
    const menuButton = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");

    const syncMenuState = () => {
        if (!menuButton || !navLinks) return;
        const isOpen = navLinks.classList.contains("active");
        menuButton.setAttribute("aria-expanded", String(isOpen));
        menuButton.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    };

    if (menuButton && navLinks) {
        menuButton.addEventListener("click", syncMenuState);
        navLinks.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", () => {
                navLinks.classList.remove("active");
                syncMenuState();
            });
        });
    }
})();
