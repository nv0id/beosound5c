// Shared "is this page on screen?" check for softarc pages that run as
// iframes inside the main UI.
//
// The main UI never destroys these iframes. When you navigate away it
// parks them in #iframe-preload-container (off-screen, 1x1, overflow
// hidden). The iframe keeps its own 1024x768 viewport while parked, so
// checks from inside the frame (body rect, innerWidth) still report a
// full-size page. The old getBoundingClientRect() check therefore always
// returned true, and parked pages kept streaming/polling indefinitely.
//
// Also note: Chromium reloads an iframe whenever it is moved in the DOM,
// so parked pages re-run their scripts off-screen. Pages must check this
// before starting anything on load, not just in their timers.
//
// Same-origin, so we can ask the parent DOM directly where our <iframe>
// element currently lives.
(function () {
    const PARK_SELECTOR = '#iframe-preload-container';

    function isPageVisible() {
        if (document.hidden) return false;
        let frame = null;
        try {
            frame = window.frameElement;     // null at top level or cross-origin
        } catch (e) {
            return true;                     // can't tell: behave as before
        }
        if (!frame) return true;             // opened directly (dev/testing)
        if (!frame.isConnected) return false;
        return !frame.closest(PARK_SELECTOR);
    }

    window.BeoPage = Object.freeze({ isPageVisible });
})();
