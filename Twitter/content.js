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
    // This is to find posts

    // First sets the CSS classes for timeline blocking
    // Then, for each post:
    // extract the author, post link, text and checkmark
    // adds or removes the "Sounds AI-written" bar
    // hides the post if you removed it, if it matches and auto-remove is on, or if it's an unfollowed checkmark account

    // Twitter reuses DOM elements as you scroll, so everything is recalculated each time
    // This is also why the Remove button reads btn.dataset.id when clicked instead of remembering the ID from when it was created.
    // Buttons only change state and then call it

    function scan() { // scan can run any number of times and give the same result
        const onFeed = /^\/(home|explore)?(\/|$)/.test(location.pathname);
        document.documentElement.classList.toggle('qx-focus', opts.focus);
        document.documentElement.classList.toggle('qx-feed', opts.focus && onFeed);
        const me = document.querySelector('[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href')?.slice(1).toLowerCase();
        const all = [];

        for (const a of document.querySelectorAll('article[data-testid="tweet"]')) {
            const name = a.querySelector('[data-testid="User-Name"]');
            const handle = [...(name?.querySelectorAll('a') || [])].map(l => l.getAttribute('href')?.slice(1).toLowerCase()).find(h => h && !h.includes('/'));
            const id = a.querySelector('a[href*="/status/"] time')?.parentElement.getAttribute('href');
            const text = a.querySelector('[data-testid="tweetText"]');
            const hits = text ? findSlop(text.textContent) : [];
            const check = !!name?.querySelector('[data-testid="icon-verified"]');

            let bar = a.querySelector(':scope > .qx-bar');
            if (hits.length && !bar) {
                bar = el('div', 'qx-bar');
                const btn = el('button', 'qx-remove', 'Remove post');
                btn.addEventListener('click', e => {
                    e.stopPropagation();
                    const current = btn.dataset.id;
                    if (!current) return;
                    removed.add(current);
                    save('qx-removed', [...removed].slice(-2000));
                    scan();
                });
                bar.append(el('span', '', 'Sounds AI-written'), btn);
                a.prepend(bar);
            }
            else if (!hits.length) bar?.remove();

            if (hits.length) {
                bar.querySelector('button').dataset.id = id || '';
                all.push(...ranges(text, hits));
            }

            const hide = removed.has(id) || (opts.slop && hits.length > 0) || (opts.checks && check && handle && handle !== me && follows(a, handle) === false);

            a.classList.toggle('qx-hidden', !!hide);
        }

        if (window.Highlight) CSS.highlights.set('qx-slop', new Highlight(...all));
    } 

    // 5. Control panel
    // A loop builds the three toggle buttons. Each click flips an option, saves it and rescans.
    const panel = el('div', 'qx-panel');

    for (const [key, label] of [['slop', 'Auto-remove AI posts'], ['checks', 'Hide checkmarks I don’t follow'], ['focus', 'Block timeline']]) {
        const b = el('button', '', label);
        const paint = () => b.setAttribute('aria-pressed', opts[key]);
        b.addEventListener('click', () => { opts[key] = !opts[key]; save('qx-opts', opts); paint(); scan(); });
        paint();
        panel.append(b);
    }
    
    const toggle = el('button', 'qx-toggle', 'Quiet X');
    toggle.addEventListener('click', () => panel.classList.toggle('qx-open'));
    const box = el('div', 'qx-box');
    box.append(panel, toggle);
    document.body.append(box);

    // 6. MutationObserver -> queued scan()
    // This is to keep up with scrolling

    // Twitter loads posts dynamically, so a MutationObserver calls queue() whenever the page changes
    // Queue batches bursts of changes into one scan every 150 ms
    // It disconnects the observer while scanning so that adding our own bar doesn't trigger another scan, which would loop

    // One limitation of that last step: navigating within X doesn't reload the page
    // Timeline blocking updates only because navigation also changes the DOM, which triggers a scan

    // Next would be style.css, which does the actual hiding and highlighting

    let queued = false;

    const queue = () => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
            queued = false;
            observer.disconnect();
            scan();
            observer.observe(document.body, watch);
        }, 150);
    };

    const watch = { childList: true, subtree: true, characterData: true };
    const observer = new MutationObserver(queue);
    observer.observe(document.body, watch);
    queue();

})();