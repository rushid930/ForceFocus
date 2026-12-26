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
    // opts holds the three switches
    const opts = load('qx-opts',
                    {slop: false,
                    checks: false,
                    focus: false});
    // removed is a Set of post links you've dismissed
    const removed = new Set(load('qx-removed', []));

    // 2. Detection (pure logic, no page access)
    // This normalizes case, curly apostrophes and whitespace
    // It then goes word by word, looks up phrases starting with that word, and checks that each match doesn't end mid-word
    // It returns [start, end] character offsets

    const index = new Map(); // first word -> phrases
    // Phrases grouped by first word, so each post is checked quickly

    for (const p of SLOP_PHRASES) {
        const first = p.match(/[a-z0-9']+/)?.[0];
        if (!index.has(first)) index.set(first, []);
        index.get(first).push(p);
    }

    function findSlop(text) { // returns [[start, end], ...]
        const t = text.toLowerCase().replace(/’/g, "'").replace(/\s/g, ' ');
        const hits = [];

        for (const m of t.matchAll(/[a-z0-9']+/g))
            for (const p of index.get(m[0]) || [])
                if (t.startsWith(p, m.index) && !/[a-z0-9]/.test(t[m.index + p.length] || ''))
                    hits.push([m.index, m.index + p.length]);

        return hits;
    }

    // 3. Page helpers
    // A post's text is split across several DOM nodes (links, hashtags, spans)
    // This walks the text nodes, records where each begins, and converts the offsets into DOM Range objects
    // Those feed the CSS Custom Highlight API, which colors text without modifying Twitter's markup
    // That matters because React owns those nodes

    function ranges(el, hits) { // offsets -> DOM Ranges
        // A TreeWalker collects each text node with its starting offset, then you map each hit's ends back to a node.
        const nodes = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n, pos = 0;

        while ((n = walk.nextNode())) {
            nodes.push([n, pos]); pos += n.length;
        }

        const at = i => {
            const [node, start] = nodes.findLast(x => x[1] <= i);
            return [node, i - start];
        };

        return hits.map(([a, b]) => {
            const r = new Range();
            r.setStart(...at(a)); r.setEnd(...at(b));
            return r;
        });
    }

    // Twitter keeps "do I follow this author?" in its React data, not in the visible page.
    // React attaches an internal object (a "fiber") to DOM elements
    // The function climbs up to 30 parents looking for a user object matching the handle, and returns true, false or null
    // Only an explicit false hides a post
    function follows(article, handle) { // true / false / null
        const key = Object.keys(article).find(k => k.startsWith('__reactFiber$'));

        for (let f = article[key], i = 0; f && i < 30; f = f.return, i++) {
            const p = f.memoizedProps;

            for (const u of [p?.tweet?.user, p?.tweet?.retweeted_status?.user, p?.user])
                if (u?.screen_name?.toLowerCase() === handle && typeof u.following === 'boolean')
                    return u.following;
        }

        return null; // unknown: leave the post visible
    }

    function el(tag, cls, text) { // builds an element
        const e = document.createElement(tag);
        e.className = cls;
        
        if (text) e.textContent = text;

        return e;
    }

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