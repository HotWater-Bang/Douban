(() => {
    'use strict';

    const nav = document.querySelector('#db-global-nav .global-nav-items');
    if (!nav) return;

    const descriptions = {
        '豆瓣': '浏览关注动态与社区内容',
        '读书': '查找图书、浏览书评与记录阅读',
        '电影': '查找影视作品、浏览影评与记录观影',
        '音乐': '查找唱片、发现音乐与浏览乐评',
        '播客': '发现播客节目与单集',
        '同城': '发现所在城市的演出、展览与活动',
        '小组': '加入兴趣小组与参与话题讨论',
        '阅读': '阅读原创小说、电子书与连载作品',
        'FM': '收听个性化音乐电台',
        '时间': '探索人文艺术与知识类音视频课程',
        '豆品': '选购豆瓣文创与生活用品'
    };

    let active = null;
    let timer;

    function hide() {
        clearTimeout(timer);
        if (active) active.tip.hidden = true;
        active = null;
    }

    // 提示放在 body 下，避免被窄屏横向滚动的导航栏裁切。
    function position() {
        if (!active || active.tip.hidden) return;
        const {link, tip} = active;
        const bar = nav.getBoundingClientRect();
        const rect = link.getBoundingClientRect();
        const width = document.documentElement.clientWidth;
        const start = Math.max(0, bar.left, rect.left);
        const end = Math.min(width, bar.right, rect.right);
        if (start >= end || rect.bottom <= 0 || rect.top >= window.innerHeight) {
            hide();
            return;
        }
        const center = (start + end) / 2;
        const left = Math.max(8, Math.min(center - tip.offsetWidth / 2, width - tip.offsetWidth - 8));
        tip.style.left = left + 'px';
        tip.style.top = rect.bottom + 'px';
        tip.style.setProperty('--arrow-x', Math.max(8, Math.min(center - left, tip.offsetWidth - 8)) + 'px');
    }

    function show(item, delay) {
        hide();
        active = item;
        const reveal = () => {
            item.tip.hidden = false;
            position();
        };
        if (delay) timer = setTimeout(reveal, delay);
        else reveal();
    }

    nav.querySelectorAll('a').forEach((link, index) => {
        const description = descriptions[link.textContent.trim()];
        if (!description) return;
        const tip = document.createElement('div');
        tip.id = 'channel-tip-' + index;
        tip.className = 'channel-tip';
        tip.setAttribute('role', 'tooltip');
        tip.hidden = true;
        tip.textContent = description;
        document.body.append(tip);
        link.setAttribute('aria-describedby', tip.id);
        const item = {link, tip};
        link.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'touch') show(item, 500);
        });
        link.addEventListener('pointerleave', event => {
            if (active === item && event.relatedTarget !== tip) hide();
        });
        tip.addEventListener('pointerleave', event => {
            if (active === item && event.relatedTarget !== link) hide();
        });
        link.addEventListener('focus', () => {
            if (link.matches(':focus-visible')) show(item, 0);
        });
        link.addEventListener('blur', () => {
            if (active === item) hide();
        });
        link.addEventListener('click', hide);
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') hide();
    });
    window.addEventListener('blur', hide);
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
})();