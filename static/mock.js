/* This file is licensed under AGPL-3.0 */

/**
 * Universal Mock Tool for Jimaku
 * Helps in testing frontend performance and behavior with large datasets.
 */

window.JimakuMock = {
    currentEntries: [],

    /**
     * Renders entries from a JSON URL into a container.
     */
    async init(containerSelector, jsonUrl, options = {}) {
        const container = document.querySelector(containerSelector);
        if (!container) return;

        const { repeat = 1, delay = 0, autoInit = true } = options;

        try {
            if (delay > 0) await new Promise(r => setTimeout(r, delay));

            const response = await fetch(jsonUrl);
            if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${jsonUrl}`);
            const data = await response.json();

            this.currentEntries = data;
            this.renderEntries(container, data, repeat);

            if (autoInit) {
                this.triggerFrontendInit(container);
            }
        } catch (e) {
            console.error('[Mock] Initialization failed:', e);
        }
    },

    /**
     * Generates random entries for stress testing.
     */
    generateRandomEntries(count) {
        const data = [];
        const titles = ["Attack on Titan", "One Piece", "Naruto", "Death Note", "Fullmetal Alchemist", "Steins;Gate", "Cowboy Bebop", "Spirited Away", "Princess Mononoke", "Your Name"];
        for (let i = 0; i < count; i++) {
            const title = titles[i % titles.length] + " " + (i + 1);
            data.push({
                name: title,
                original_name: title,
                last_updated_at: Math.floor(Date.now() / 1000 - Math.random() * 31536000),
                anilist_id: 1000 + i,
                title: { romaji: title, english: "English " + title, native: "Native " + title }
            });
        }
        return data;
    },

    /**
     * Renders the "Index" view (list of folders).
     */
    renderEntries(container, data, repeat) {
        this.clearContainer(container);
        const fragment = document.createDocumentFragment();

        for (let i = 0; i < repeat; i++) {
            data.forEach((item, index) => {
                const globalIndex = i * data.length + index + 1;
                const entryData = this.mapToEntryData(item, globalIndex, i > 0);
                
                const entryEl = html('div.entry', { dataset: { extra: JSON.stringify(entryData) } },
                    html('a.table-data.file-name', { 
                        href: `/entry/${globalIndex}`,
                        onclick: (e) => {
                            e.preventDefault();
                            this.showEntryView(entryData);
                        }
                    }, entryData.name),
                    html('span.table-data.file-modified', { title: new Date(entryData.last_modified * 1000).toISOString() }, 
                        new Date(entryData.last_modified * 1000).toISOString())
                );
                fragment.appendChild(entryEl);
            });
        }
        container.appendChild(fragment);
        this.updateFileCountDisplay(data.length * repeat);
    },

    /**
     * Renders the "Entry" view (list of files).
     */
    showEntryView(entry) {
        const container = document.querySelector('.files');
        if (!container) return;

        // Change columns for file view (Jimaku uses 4 columns for entry view)
        container.dataset.columns = '4';
        
        // Update Headers
        const headers = container.querySelector('.table-headers');
        headers.innerHTML = '';
        headers.appendChild(html('span.table-header', html('input.bulk-check', { type: 'checkbox', autocomplete: 'off' })));
        headers.appendChild(html('span.table-header.sorting-ascending', { dataset: { sortBy: 'name' } }, 'Name'));
        headers.appendChild(html('span.table-header', { dataset: { sortBy: 'size' } }, 'Size'));
        headers.appendChild(html('span.table-header', { dataset: { sortBy: 'last-modified' } }, 'Date'));

        this.clearEntries(container);

        // Add a "Back" button in the commands area if it doesn't exist
        this.ensureBackButton();

        // Update Title (optional, but good for feedback)
        const branding = document.querySelector('.branding');
        if (branding) branding.textContent = `Jimaku > ${entry.name}`;

        // Generate some random files for this entry
        const fileCount = 12 + Math.floor(Math.random() * 20);
        const files = [];
        for (let i = 1; i <= fileCount; i++) {
            const fileName = `${entry.name} - ${String(i).padStart(2, '0')}.ass`;
            const size = 50000 + Math.floor(Math.random() * 100000);
            const mtime = entry.last_modified - (fileCount - i) * 3600;
            files.push({
                name: fileName,
                size: size,
                last_modified: new Date(mtime * 1000).toISOString(),
                url: '#'
            });
        }

        const fragment = document.createDocumentFragment();
        files.forEach(file => {
            const fileEl = html('div.entry', { dataset: { extra: JSON.stringify(file) } },
                html('span.table-data.file-bulk', html('input', { type: 'checkbox', autocomplete: 'off' })),
                html('a.table-data.file-name', { href: file.url }, file.name),
                html('span.table-data.file-size', this.formatSize(file.size)),
                html('span.table-data.file-modified', { title: file.last_modified }, file.last_modified)
            );
            fragment.appendChild(fileEl);
        });
        container.appendChild(fragment);

        // Re-init frontend logic for the new view
        this.triggerFrontendInit(container);
        this.updateFileCountDisplay(fileCount);
        
        // Update URL to reflect entry (simulation)
        const newUrl = new URL(window.location);
        newUrl.searchParams.set('view', 'entry');
        newUrl.searchParams.set('id', entry.id);
        window.history.pushState({}, '', newUrl);
    },

    ensureBackButton() {
        if (document.getElementById('mock-back-button')) return;
        const commands = document.querySelector('.commands');
        if (commands) {
            const backBtn = html('button#mock-back-button.button', '← Back', {
                onclick: () => {
                    window.history.back();
                }
            });
            commands.prepend(backBtn);
        }
    },

    restoreIndexView() {
        const branding = document.querySelector('.branding');
        if (branding) branding.textContent = 'Jimaku';
        
        const backBtn = document.getElementById('mock-back-button');
        if (backBtn) backBtn.remove();

        const container = document.querySelector('.files');
        if (!container) return;
        container.dataset.columns = '2';

        const headers = container.querySelector('.table-headers');
        headers.innerHTML = `
            <span class="table-header sorting-ascending" data-sort-by="name">Name</span>
            <span class="table-header" data-sort-by="last-modified">Date</span>
        `;

        const params = new URLSearchParams(window.location.search);
        const repeat = parseInt(params.get('mock_repeat') || '1', 10);
        const mockRandom = params.get('mock_random');
        
        let data = this.currentEntries;
        if (mockRandom && data.length === 0) {
            data = this.generateRandomEntries(parseInt(mockRandom, 10));
        }

        this.renderEntries(container, data, repeat);
        this.triggerFrontendInit(container);
    },

    clearContainer(container) {
        const entries = container.querySelectorAll('.entry');
        entries.forEach(el => el.remove());
        const loadingEl = document.getElementById('mock-loading');
        if (loadingEl) loadingEl.remove();
    },

    clearEntries(container) {
        const entries = container.querySelectorAll('.entry');
        entries.forEach(el => el.remove());
    },

    updateFileCountDisplay(count) {
        const totalCountEl = document.getElementById('total-file-count');
        if (totalCountEl) {
            totalCountEl.textContent = `${count} ${count === 1 ? 'item' : 'items'}`;
        }
    },

    formatSize(size) {
        const i = size == 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
        return Number((size / Math.pow(1024, i)).toFixed(2)) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i];
    },

    mapToEntryData(item, id, isRepeat) {
        const name = item.original_name || item.name;
        const last_modified = item.last_updated_at || item.last_modified;
        return {
            id,
            name: isRepeat ? `${name} [${id}]` : name,
            flags: item.flags || 0,
            last_modified: last_modified,
            anilist_id: item.anilist_id || null,
            tmdb_id: item.tmdb_id || null,
            english_name: item.title?.english || item.english_name || name,
            japanese_name: item.title?.native || item.japanese_name || name
        };
    },

    triggerFrontendInit(container) {
        if (typeof parseEntryObjects === 'function') parseEntryObjects();
        if (typeof buildSearchIndex === 'function') buildSearchIndex();
        if (typeof changeModifiedToRelative === 'function') changeModifiedToRelative();
        if (typeof localizeHoverOverDates === 'function') localizeHoverOverDates();
        if (typeof processBookmarkButtons === 'function') processBookmarkButtons();
        
        // Re-init TableSorter and BulkOps for entry view
        if (container.dataset.columns === '4') {
            window.__bulk = new BulkFilesOperations(container, 999, {
                totalFileCount: document.getElementById('total-file-count'),
                selectedFileCount: document.getElementById('selected-file-count'),
            });
        }
        
        const filterElement = document.getElementById('search-files');
        if (filterElement && filterElement.value && typeof filterEntries === 'function') {
            filterEntries(filterElement.value);
        }
    }
};

(function() {
    const params = new URLSearchParams(window.location.search);
    const mockUrl = params.get('mock_url');
    const mockRandom = params.get('mock_random');
    const containerSelector = params.get('mock_container') || '.files';

    window.onpopstate = () => {
        const currentParams = new URLSearchParams(window.location.search);
        if (!currentParams.has('view')) {
            JimakuMock.restoreIndexView();
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        const container = document.querySelector(containerSelector);
        if (!container) return;
        
        if (mockRandom) {
            const count = parseInt(mockRandom, 10);
            const data = JimakuMock.generateRandomEntries(count);
            JimakuMock.currentEntries = data;
            JimakuMock.renderEntries(container, data, 1);
            JimakuMock.triggerFrontendInit(container);
        } else if (mockUrl) {
            const repeat = parseInt(params.get('mock_repeat') || '1', 10);
            JimakuMock.init(containerSelector, mockUrl, { repeat });
        }
    });

    const mockApi = params.get('mock_api');
    if (mockApi) {
        const [path, jsonUrl] = mockApi.split(':');
        const repeat = parseInt(params.get('mock_api_repeat') || '1', 10);
        JimakuMock.mockApi(path, jsonUrl, { repeat });
    }
})();