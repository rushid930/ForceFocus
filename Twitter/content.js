(() => {
    // Saved State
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


})();