(() => {
    // 1. State
    // load and save are thin wrappers around localStorage that swallow errors
    const load = (k, d) => {
        try {
            return JSON.parse(localStorage.getItem(k)) ?? d;
        }
        catch {
            return d;
        }
    };
    const save = (k, v) => {
        try {
            localStorage.setItem(k, JSON.stringify(v));
        }
        catch {}
    };
    const opts = { slop: false, checks: false, focus: false };
    const removed = new Set();

    // 2. Detection (pure logic, no page access)
    const index = new Map();               // first word -> phrases
    function findSlop(text) {}             // returns [[start, end], ...]

    // 3. Page helpers
    function ranges(element, hits) {}      // offsets -> DOM Ranges
    function follows(article, handle) {}   // true / false / null
    function el(tag, className, text) {}   // builds an element

    // 4. Core: make the page match the state
    function scan() {}

    // 5. Control panel
    // 6. MutationObserver -> queued scan()

})();