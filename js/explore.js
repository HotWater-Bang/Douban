
'use strict';

const catalogue = window.localCatalogue;
const explorer = document.querySelector('.explore');
const tabs = ['all', 'hot', 'latest', 'high', 'hidden'];
const sortKeys = ['mixed', 'hot', 'release', 'rating', 'comments', 'reviews', 'votes'];
const sortNames = [...catalogue.sorts, '短评数优先', '影评数优先', '评价人数优先'];
const countLabels = {comments:'短评', reviews:'影评', votes:'评价'};
// mixed 表示跟随栏目默认顺序。把默认标记放在实际规则旁，避免同一种顺序出现两个入口。
const defaultOrder = {all:'mixed', hot:'hot', latest:'release', high:'rating', hidden:'mixed'};
function sortLabel(tab, key) {
    return tab === 'hidden' && key === 'mixed' ? '片单原序' : sortNames[sortKeys.indexOf(key)];
}
function normalizedSort(tab, sort) {
    if (sort === defaultOrder[tab] || (tab === 'hidden' && sort === 'hot' && !hiddenHasRank)) return 'mixed';
    return sort;
}
const lengths = ['全部','90 分钟以下','90–119 分钟','120–149 分钟','150 分钟及以上'];
const companies = [...new Set(Object.values(window.movieMeta).flatMap(x => x.companies))];
const companyFrequency = name => Object.values(window.movieMeta).filter(x=>x.companies.includes(name)).length;
companies.sort((a,b) => companyFrequency(b)-companyFrequency(a) || a.localeCompare(b,'zh-CN'));
function lengthGroup(minutes) {
    return lengths[minutes < 90 ? 1 : minutes < 120 ? 2 : minutes < 150 ? 3 : 4];
}
const eras = ['全部', '2020年代', '2010年代', '2000年代', '1990年代', '1980年代', '1970年代', '1970年以前'];
const western = new Set('美国 加拿大 英国 法国 德国 西德 意大利 西班牙 俄罗斯 苏联 爱尔兰 瑞典 丹麦 摩纳哥 波兰 罗马尼亚 挪威 芬兰 冰岛 比利时 荷兰 瑞士 奥地利 葡萄牙 捷克 乌克兰 希腊 匈牙利 澳大利亚 新西兰'.split(' '));
const chinese = new Set(['中国大陆', '中国香港', '中国台湾', '中国澳门']);
// 常用项位置固定。保留原菜单词表，并收录整个片库中出现的其他值。
function multiFilter(key, name, field, common) {
    const primary = ['全部', ...common.split(' ')];
    const vocabulary = new Set([...catalogue[field], ...catalogue.movies.flatMap(movie => movie[field])]);
    const extra = [...vocabulary].filter(item => item && !primary.includes(item))
        .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    return {key, name, multiple: true, primaryCount: primary.length, options: [...primary, ...extra]};
}
const controls = [
    multiFilter('genre', '类型', 'genres', '剧情 喜剧 爱情 动作 科幻 动画 悬疑 犯罪 惊悚 冒险 恐怖 历史 奇幻 战争 传记 家庭 歌舞'),
    multiFilter('region', '地区', 'regions', '华语 欧美 韩国 日本 中国大陆 美国 中国香港 中国台湾 英国 法国 德国 意大利 西班牙 印度 加拿大 丹麦'),
    {key: 'era', name: '年代', options: eras},
    {key: 'length', name: '片长', options: lengths},
    {key: 'company', name: '出品公司', options: ['全部', ...companies]},
    {key: 'sort', name: '排序', options: sortNames, values: sortKeys},
];
const defaults = {tab: 'all', genre: [], region: [], era: '', length: '', company: '', sort: 'mixed', min: 0, max: 10, unwatched: false, playable: false};
const movieMap = new Map(catalogue.movies.map(movie => [movie.id, movie]));
const hotRank = new Map(catalogue.shelves.hot.map((id, index) => [id, index]));
const hiddenHasRank = catalogue.shelves.hidden.some(id => hotRank.has(id));
const latestMatches = new Set(catalogue.latestMatches);
const played = new Set(catalogue.playableDemo);
const watched = new Set(catalogue.watchedDemo);

const menu = explorer.querySelector('.explore-menu');
const allBar = explorer.querySelector('.explore-all-sticky');
const count = document.querySelector('#count');
const reset = document.querySelector('#reset');
const chosen = document.querySelector('#chosen');
const selectorTitles = allBar.querySelectorAll('.base-selector-title');
const movieList = explorer.querySelector('.subject-list-list');
const more = explorer.querySelector('.subject-list-more');
const emptyResult = document.querySelector('#empty-movies');
const cardTemplate = document.querySelector('#movie-card');
const ratingDialog = document.querySelector('#rating-dialog');
const slider = ratingDialog.querySelector('.drc-slider');
const handles = [...slider.querySelectorAll('.drc-slider-thumb')];
const ranges = handles.map(thumb => thumb.querySelector('input'));
const progress = slider.querySelector('.drc-slider-progress');

let activeMenu;
let activeRatingButton;
let shown = 0;
let state = readState();

function readState() {
    const query = new URLSearchParams(location.search);
    const tab = query.get('tab');
    const next = {...defaults, tab: tabs.includes(tab) ? tab : defaults.tab};
    for (const control of controls) {
        const {key, options, values, multiple} = control;
        const valid = values || options.slice(1);
        if (multiple) {
            next[key] = [...new Set(query.getAll(key).filter(item => valid.includes(item)))];
        } else if (valid.includes(query.get(key))) {
            next[key] = query.get(key);
        }
    }
    next.sort = normalizedSort(next.tab, next.sort);
    const min = readScore(query.get('min'), 0);
    const max = readScore(query.get('max'), 10);
    if (min <= max) {
        next.min = min;
        next.max = max;
    }
    next.unwatched = query.get('unwatched') === '1';
    next.playable = query.get('playable') === '1';
    return next;
}

function readScore(value, fallback) {
    if (value === null || value.trim() === '') return fallback;
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.round(Math.min(10, Math.max(0, number)) * 10) / 10;
}

function updateState(changes) {
    const next = {...state, ...changes};
    const url = new URL(location.href);
    url.search = '';
    for (const [key, value] of Object.entries(next)) {
        if (Array.isArray(value)) {
            for (const item of value) url.searchParams.append(key, item);
        } else if (value !== defaults[key]) {
            url.searchParams.set(key, value === true ? '1' : value);
        }
    }
    if (url.href === location.href) return;
    history.pushState(null, '', url);
    state = next;
    render();
}

function makeButton(text, className) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    return button;
}

function replaceTitle(element, button) {
    element.replaceWith(button);
    return button;
}

function markSelected(button, selected) {
    button.parentElement.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
}

const tabButtons = [...menu.children].map((item, index) => {
    const button = makeButton(item.textContent.trim(), 'local-tab');
    item.replaceChildren(button);
    button.addEventListener('click', () => {
        const tab = tabs[index];
        if (tab === state.tab) return;
        closeMenu();
        updateState({tab, sort: normalizedSort(tab, state.sort)});
    });
    return button;
});

function resetFilters() {
    closeMenu();
    updateState({...defaults, tab:state.tab});
    tabButtons[tabs.indexOf(state.tab)].focus({preventScroll:true});
}
reset.addEventListener('click', resetFilters);
document.querySelector('#retry').addEventListener('click', resetFilters);
function toggleFilter(key, value) {
    const selected = state[key];
    if (!value) {
        if (selected.length) updateState({[key]: []});
        return;
    }
    const next = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value];
    updateState({[key]: next});
}

const selectorMenus = controls.map((filter, index) => {
    const {key, name, options, values, multiple, primaryCount} = filter;
    const title = selectorTitles[index];
    const button = replaceTitle(title, makeButton(name, title.className));
    const wrapper = button.parentElement;
    const panel = document.createElement('div');
    panel.className = 'expand-card';
    panel.id = 'filter-' + key;
    panel.hidden = true;
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    const tagGroup = document.createElement('div');
    tagGroup.className = 'tag-group';
    const list = document.createElement('ul');
    list.className = 'tag-group-list';
    let extraList, moreButton;
    function showExtra(expanded) {
        extraList.hidden = !expanded;
        moreButton.setAttribute('aria-expanded', String(expanded));
        moreButton.textContent = expanded ? '更少' : '更多';
    }
    if (multiple && primaryCount < options.length) {
        extraList = document.createElement('ul');
        extraList.id = key + '-extra';
        extraList.className = 'tag-group-list extra-options';
        moreButton = makeButton('', 'more-options');
        moreButton.setAttribute('aria-controls', extraList.id);
        moreButton.addEventListener('click', () => showExtra(extraList.hidden));
        showExtra(false);
    }
    const choices = options.map((label, position) => {
        const element = document.createElement('li');
        element.className = 'tag-group-item';
        const choice = makeButton(label, 'drc-label tag-group-label button default white primary local-choice');
        const value = values?.[position] ?? (position === 0 ? '' : label);
        element.append(choice);
        const target = extraList && position >= primaryCount ? extraList : list;
        target.append(element);
        choice.addEventListener('click', () => {
            if (multiple) {
                toggleFilter(key, value);
                return;
            }
            closeMenu(true);
            updateState({[key]: key === 'sort' ? normalizedSort(state.tab, value) : value});
        });
        return {choice, value};
    });
    tagGroup.append(list);
    if (extraList) {
        const trigger = document.createElement('li');
        trigger.className = 'tag-group-item';
        trigger.append(moreButton);
        list.append(trigger);
        tagGroup.append(extraList);
    }
    if (multiple) {
        const bar = document.createElement('div');
        bar.className = 'multi-bar';
        const hint = document.createElement('span');
        hint.id = key + '-hint';
        hint.textContent = '可多选，符合任一' + name + '即可。再次点击可取消。';
        button.setAttribute('aria-describedby', hint.id);
        const done = makeButton('完成', 'multi-done');
        done.addEventListener('click', () => closeMenu(true));
        bar.append(hint, done);
        tagGroup.append(bar);
    }
    if (key === 'sort') {
        const note = document.createElement('p');
        note.className = 'filter-hint';
        note.id = 'order-note';
        panel.append(tagGroup, note);
        button.setAttribute('aria-describedby', note.id);
    } else {
        const main = document.createElement('div');
        main.className = 'base-selector-main';
        main.append(tagGroup);
        panel.append(main);
    }
    if (key === 'company' || key === 'length') {
        const hint = document.createElement('p');
        hint.className = 'filter-hint';
        hint.textContent = key === 'company' ? '仅列出已核实的部分出品公司，联合出品的影片可按任一已收录公司筛选。' : '同一影片有多个版本时，任一版本符合即可。';
        panel.append(hint);
    }
    document.querySelector(key === 'sort' ? '#order-panel' : '#panels').append(panel);
    const selector = {key, name, button, wrapper, panel, choices, multiple};
    button.addEventListener('click', () => {
        if (activeMenu === selector) {
            closeMenu();
            return;
        }
        closeMenu();
        activeMenu = selector;
        if (extraList) showExtra(state[key].some(item => options.indexOf(item) >= primaryCount));

        wrapper.classList.add('expand');
        panel.hidden = false;
        panel.scrollTop = 0;
        button.setAttribute('aria-expanded', 'true');

        if (allBar.getBoundingClientRect().top < 0 || panel.getBoundingClientRect().bottom > innerHeight) {
            allBar.scrollIntoView({block: 'start', inline: 'nearest'});
        }
    });
    return selector;
});

function closeMenu(restoreFocus = false) {
    if (!activeMenu) return;
    const {button, wrapper, panel} = activeMenu;
    button.setAttribute('aria-expanded', 'false');
    wrapper.classList.remove('expand');
    panel.hidden = true;
    activeMenu = null;
    if (restoreFocus) button.focus();
}

const ratingButtons = [...explorer.querySelectorAll('.rating-range-title')].map(title => {
    const button = replaceTitle(title, makeButton('评分区间', title.className));
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
        closeMenu();
        activeRatingButton = button;
        ranges[0].value = state.min;
        ranges[1].value = state.max;
        paintRange();
        ratingDialog.showModal();
    });
    return button;
});

for (const [index, range] of ranges.entries()) {
    slider.append(range);
    range.classList.add('local-range-input');
    range.addEventListener('input', () => {
        if (+ranges[0].value > +ranges[1].value) range.value = ranges[1 - index].value;
        paintRange();
    });
}

function formatScore(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function paintRange() {
    const [min, max] = ranges.map(range => +range.value);
    progress.style.left = min * 10 + '%';
    progress.style.width = (max - min) * 10 + '%';
    slider.classList.toggle('close-scores', max - min < 1.4);
    ranges[0].classList.toggle('range-on-top', max === 10 && min === max);
    for (const [index, value] of [min, max].entries()) {
        handles[index].style.left = value * 10 + '%';
        handles[index].querySelector('.drc-slider-mark').textContent = formatScore(value) + '分';
        ranges[index].setAttribute('aria-valuetext', formatScore(value) + '分');
    }
}

slider.addEventListener('pointerdown', event => {
    if (event.target.matches('input')) return;
    const track = slider.querySelector('.drc-slider-track').getBoundingClientRect();
    const position = Math.max(0, Math.min(10, (event.clientX - track.left) / track.width * 10));
    const [min, max] = ranges.map(range => +range.value);
    const range = ranges[position < (min + max) / 2 ? 0 : 1];
    range.value = position;
    range.focus();
    paintRange();
});

ratingDialog.querySelector('.drc-modal-confirm').addEventListener('click', () => {
    ratingDialog.close();
    updateState({min: +ranges[0].value, max: +ranges[1].value});
});
for (const button of ratingDialog.querySelectorAll('.drc-modal-cancel, .drc-modal-close')) {
    button.addEventListener('click', () => ratingDialog.close());
}
ratingDialog.addEventListener('click', event => {
    if (event.target !== ratingDialog) return;
    const {left, right, top, bottom} = ratingDialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) ratingDialog.close();
});
ratingDialog.addEventListener('close', () => activeRatingButton?.focus());

const checkboxes = [...explorer.querySelectorAll('input[type=checkbox]')];
for (const checkbox of checkboxes) {
    checkbox.addEventListener('change', () => {
        updateState({[checkbox.value === 'playable' ? 'playable' : 'unwatched']: checkbox.checked});
    });
}

function regionMatches(movie) {
    return !state.region.length || state.region.some(value => {
        if (value === '华语') return movie.regions.some(region => chinese.has(region));
        if (value === '欧美') return movie.regions.some(region => western.has(region));
        return movie.regions.includes(value);
    });
}

function eraMatches(movie) {
    if (!state.era) return true;
    if (!movie.year) return false;
    if (state.era === '1970年以前') return movie.year < 1970;
    const decade = Number(state.era.slice(0, 4));
    return movie.year >= decade && movie.year < decade + 10;
}

function results() {
    let pool;
    switch (state.tab) {
        case 'hot':
        case 'hidden':
            pool = catalogue.shelves[state.tab].map(id => movieMap.get(id));
            break;
        case 'latest':
            pool = catalogue.movies.filter(movie => movie.year && movie.year >= 2025);
            pool.sort((a, b) => b.year - a.year || Number(latestMatches.has(b.id)) - Number(latestMatches.has(a.id)));
            break;
        case 'high':
            pool = catalogue.movies.filter(movie => movie.rating >= 8);
            pool.sort((a, b) => b.rating - a.rating);
            break;
        default:
            pool = catalogue.movies;
    }
    const filtered = pool.filter(movie => (
        (!state.genre.length || state.genre.some(genre => movie.genres.includes(genre))) &&
        regionMatches(movie) && eraMatches(movie) &&
        (!state.length || window.movieMeta[movie.id].minutes.some(n => lengthGroup(n) === state.length)) &&
        (!state.company || window.movieMeta[movie.id].companies.includes(state.company)) &&
        ((state.min === 0 && state.max === 10) ||
            (movie.rating !== null && movie.rating >= state.min && movie.rating <= state.max)) &&
        (!state.playable || played.has(movie.title)) &&
        (!state.unwatched || !watched.has(movie.title))
    ));
    if (state.sort === 'rating') filtered.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    if (state.sort === 'release') filtered.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    if (state.sort === 'hot') filtered.sort((a, b) => (hotRank.get(a.id) ?? Infinity) - (hotRank.get(b.id) ?? Infinity));
    if (countLabels[state.sort]) {
        const value = movie => window.movieMeta[movie.id][state.sort] ?? -1;
        filtered.sort((a, b) => value(b) - value(a));
    }
    return filtered;
}

function makeCard(movie) {
    const card = cardTemplate.content.cloneNode(true);
    const link = card.querySelector('a');
    link.href = movie.href;
    link.rel = 'noopener noreferrer';
    const image = card.querySelector('img');
    image.src = movie.cover;
    image.loading = 'lazy';
    card.querySelector('.drc-subject-info-title-text').textContent = movie.title;
    card.querySelector('.drc-subject-info-subtitle').textContent = movie.subtitle;
    card.querySelector('.drc-subject-info-subtitle').title = movie.subtitle;
    const rating = card.querySelector('.drc-rating');
    rating.querySelector('.drc-rating-num').textContent = movie.rating === null ? '暂无评分' : movie.rating.toFixed(1);
    if (countLabels[state.sort]) {
        const n = window.movieMeta[movie.id][state.sort];
        const metric = document.createElement('span');
        metric.className = 'metric';
        metric.textContent = n == null ? '暂无统计' : n.toLocaleString('zh-CN') + (state.sort === 'votes' ? ' 人评价' : ' 条' + countLabels[state.sort]);
        rating.after(metric);
    }
    const stars = rating.querySelector('.drc-rating-stars');
    stars.removeAttribute('data-rating');
    stars.setAttribute('aria-hidden', 'true');
    stars.hidden = movie.stars.length === 0;
    for (const [index, star] of [...stars.children].entries()) {
        star.className = 'drc-rating-stars-item drc-rating-stars-item-' + (movie.stars[index] ?? 'gray') + ' m';
    }
    card.querySelector('li').dataset.movieId = movie.id;
    return card;
}

function appendResults(matches) {
    const pageSize = state.tab === 'all' ? 16 : 20;
    const batch = matches.slice(shown, shown + pageSize);
    const fragment = document.createDocumentFragment();
    for (const movie of batch) fragment.append(makeCard(movie));
    movieList.append(fragment);
    shown += batch.length;
    more.hidden = shown >= matches.length;
    emptyResult.hidden = matches.length > 0;
}

function addChip(label, changes, name = '', connector = '') {
    const chip = makeButton(label + ' ×', 'remove-choice');
    chip.setAttribute('aria-label', '移除' + name + ' ' + label);
    chip.addEventListener('click', () => {
        closeMenu();
        const index = [...chosen.querySelectorAll('button')].indexOf(chip);
        updateState(changes);
        const buttons = chosen.querySelectorAll('button');
        (buttons[index] || buttons[buttons.length - 1] || tabButtons[tabs.indexOf(state.tab)]).focus({preventScroll:true});
    });
    if (connector) {
        const pair = document.createElement('span');
        pair.className = 'choice-pair';
        pair.append(connector, chip);
        chosen.append(pair);
    } else {
        chosen.append(chip);
    }
}

function render() {
    for (const [index, button] of tabButtons.entries()) markSelected(button, tabs[index] === state.tab);
    chosen.replaceChildren();
    for (const selector of selectorMenus) {
        const {key, name, button, choices} = selector;
        const value = state[key];
        const active = selector.multiple ? value.length > 0 : value !== defaults[key];
        if (key === 'sort') {
            const standard = defaultOrder[state.tab];
            const order = active ? value : standard;
            for (const {choice, value: rule} of choices) {
                choice.closest('li').hidden = rule === 'mixed' && standard !== 'mixed';
                choice.disabled = rule === 'hot' && state.tab === 'hidden' && !hiddenHasRank;
                const label = sortLabel(state.tab, rule);
                choice.textContent = label + (rule === standard ? '（默认）' : '');
                choice.setAttribute('aria-pressed', rule === order);
            }
            const note = document.getElementById('order-note');
            note.textContent = {
                all: '综合排序沿用原列表顺序。近期热度按热门片单排序，未上榜影片排在其后。',
                hot: '近期热度沿用热门片单顺序。切换排序会保留已选条件。',
                latest: '首映时间按上映年份从新到旧排列。同年影片保留原有先后顺序。',
                high: '高分优先按豆瓣评分从高到低排列。切换排序会保留已选条件。',
                hidden: hiddenHasRank ? '片单原序沿用冷门佳片的收录顺序。' : '本片单暂无热度排名，无法按近期热度排序。'
            }[state.tab];
            button.textContent = sortLabel(state.tab, order);
            button.setAttribute('aria-label', '排序，' + button.textContent + (active ? '' : '，默认'));
        } else if (selector.multiple) {
            for (const option of choices) {
                const selected = option.value ? value.includes(option.value) : !active;
                option.choice.setAttribute('aria-pressed', String(selected));
            }
            button.setAttribute('aria-label', name + (active ? '，已选' + value.join('或') : ''));
            const joinGroups = key === 'region' && state.genre.length && (state.genre.length > 1 || value.length > 1);
            value.forEach((item, index) => {
                const connector = index ? '或' : joinGroups ? '且' : '';
                addChip(item, {[key]: value.filter(x => x !== item)}, name, connector);
            });
        } else {
            for (const option of choices) option.choice.setAttribute('aria-pressed', option.value === value);
            button.textContent = name;
            button.setAttribute('aria-label', name + (active ? '，已选' + value : ''));
        }
        button.classList.toggle('local-active-filter', active);
        if (active && !selector.multiple && key !== 'sort') addChip(value, {[key]:''}, name);
    }
    const narrowed = state.min !== 0 || state.max !== 10;
    if (narrowed) addChip(formatScore(state.min) + '–' + formatScore(state.max) + ' 分', {min:0,max:10}, '评分区间');
    for (const button of ratingButtons) button.classList.toggle('rating-range-title-active', narrowed);
    if (state.unwatched) addChip('未看过', {unwatched:false});
    if (state.playable) addChip('可播放', {playable:false});
    reset.disabled = !chosen.childElementCount && state.sort === 'mixed';
    for (const checkbox of checkboxes) {
        checkbox.checked = state[checkbox.value === 'playable' ? 'playable' : 'unwatched'];
        checkbox.closest('.drc-checkbox').classList.toggle('checked', checkbox.checked);
    }
    shown = 0;
    movieList.replaceChildren();
    const matches = results();
    count.textContent = '共 ' + matches.length + ' 部';
    appendResults(matches);
}

more.querySelector('button').addEventListener('click', () => {
    const firstNew = shown;
    const matches = results();
    count.textContent = '共 ' + matches.length + ' 部';
    appendResults(matches);
    if (more.hidden) movieList.children[firstNew]?.querySelector('a')?.focus({preventScroll: true});
});
document.addEventListener('click', event => {
    if (activeMenu && !activeMenu.wrapper.contains(event.target) && !activeMenu.panel.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu(true);
});
window.addEventListener('popstate', () => {
    closeMenu();
    if (ratingDialog.open) ratingDialog.close();
    state = readState();
    render();
});
render();
