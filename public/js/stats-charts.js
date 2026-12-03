// Statistics charts (d3 v7). The CSV is fetched with d3.text and parsed with
// d3.csvParseRows: unlike d3.csv / d3.csvParse it builds no function at run time, so the
// page works under the strict CSP (no 'unsafe-eval'). Data is only ever written with
// .text() / textContent, never as HTML.
(() => {
    const figure = document.getElementById('chart');
    if (!figure || !window.d3) return;
    const d3 = window.d3;

    const COLORS = { brand: '#740606', brandLight: '#d98c8c', slate: '#475467', area: '#f3dede' };
    const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

    d3.timeFormatDefaultLocale({
        dateTime: '%A %e %B %Y à %X',
        date: '%d/%m/%Y',
        time: '%H:%M:%S',
        periods: ['AM', 'PM'],
        days: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
        shortDays: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
        months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
        shortMonths: MONTHS,
    });
    // Narrow no-break space as thousands separator and before %, as in French typography.
    const NNBSP = String.fromCharCode(0x202f);
    d3.formatDefaultLocale({ decimal: ',', thousands: NNBSP, grouping: [3], currency: ['', `${NNBSP}€`], percent: `${NNBSP}%` });

    const status = figure.querySelector('[data-chart-status]');
    const number = d3.format(',.0f');
    const percent = d3.format('.1%');

    function fail(message) {
        if (!status.isConnected) figure.append(status);
        status.textContent = message;
        status.classList.add('chart__status--error');
    }

    // Legend above the chart: [{ label, color, line }]
    function legend(items) {
        const ul = document.createElement('ul');
        ul.className = 'chart-legend';
        for (const item of items) {
            const li = document.createElement('li');
            const swatch = document.createElement('span');
            swatch.className = `chart-legend__swatch${item.line ? ' chart-legend__swatch--line' : ''}`;
            swatch.style.background = item.color;
            li.append(swatch, document.createTextNode(item.label));
            ul.append(li);
        }
        figure.prepend(ul);
    }

    // Accessible data table inside <details>, built with textContent only.
    function dataTable(headers, rows) {
        const details = document.querySelector('.chart-data');
        const wrap = details?.querySelector('.chart-data__table');
        if (!wrap) return;
        const table = document.createElement('table');
        table.className = 'table';
        const head = table.createTHead().insertRow();
        for (const h of headers) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = h;
            head.append(th);
        }
        const body = table.createTBody();
        for (const row of rows) {
            const tr = body.insertRow();
            row.forEach((cell, i) => {
                const td = tr.insertCell();
                td.dataset.label = headers[i];
                td.textContent = cell;
            });
        }
        wrap.replaceChildren(table);
        details.hidden = false;
    }

    function svgFor(width, height) {
        return d3.select(figure).append('svg')
            .attr('viewBox', `0 0 ${width} ${height}`)
            .attr('role', 'img')
            .attr('aria-labelledby', 'chart-title')
            .attr('aria-describedby', 'chart-desc');
    }

    function tooltip() {
        const tip = d3.select(figure).append('div').attr('class', 'chart-tooltip').attr('hidden', '');
        return {
            show(x, y, text) {
                tip.attr('hidden', null).text(text).style('left', `${x}px`).style('top', `${y}px`);
            },
            hide() { tip.attr('hidden', ''); },
        };
    }

    // Converts a point of the SVG (viewBox units) to pixels inside the figure.
    function toPixels(svg, x, y) {
        const node = svg.node();
        const box = node.viewBox.baseVal;
        const rect = node.getBoundingClientRect();
        const frame = figure.getBoundingClientRect();
        return [rect.left - frame.left + (x * rect.width) / box.width, rect.top - frame.top + (y * rect.height) / box.height];
    }

    const toNumber = (v) => Number(String(v).trim().replace(',', '.'));

    /* 1. Age / sex pyramid: ages, male, female (proportions) */
    function pyramid(rows) {
        const data = rows.map(([ages, male, female]) => ({ ages: ages.trim(), male: toNumber(male), female: toNumber(female) }))
            .filter((d) => d.ages && Number.isFinite(d.male) && Number.isFinite(d.female));
        if (!data.length) return fail('Le fichier ne contient aucune ligne exploitable.');

        const width = 720;
        const rowH = 38;
        const m = { top: 10, right: 24, bottom: 56, left: 24 };
        const gap = 84; // centre column with the age groups
        const height = m.top + m.bottom + rowH * data.length;
        const mid = width / 2;
        const max = d3.max(data, (d) => Math.max(d.male, d.female)) || 1;

        const left = d3.scaleLinear().domain([0, max]).nice().range([mid - gap / 2, m.left]);
        const right = d3.scaleLinear().domain(left.domain()).range([mid + gap / 2, width - m.right]);
        const y = d3.scaleBand().domain(data.map((d) => d.ages).reverse()).range([m.top, height - m.bottom]).padding(0.22);

        legend([{ label: 'Hommes', color: COLORS.brand }, { label: 'Femmes', color: COLORS.brandLight }]);
        const svg = svgFor(width, height);
        const tip = tooltip();
        const bottom = height - m.bottom;

        for (const [scale, cls] of [[left, 'grid--left'], [right, 'grid--right']]) {
            svg.append('g').attr('class', `grid ${cls}`).attr('transform', `translate(0,${bottom})`)
                .call(d3.axisBottom(scale).ticks(4).tickSize(-(bottom - m.top)).tickFormat(''));
            svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${bottom})`)
                .call(d3.axisBottom(scale).ticks(4, '%').tickSizeOuter(0));
        }

        const bars = [
            { key: 'male', label: 'Hommes', color: COLORS.brand, x: (d) => left(d.male), w: (d) => left(0) - left(d.male) },
            { key: 'female', label: 'Femmes', color: COLORS.brandLight, x: () => right(0), w: (d) => right(d.female) - right(0) },
        ];
        for (const bar of bars) {
            svg.append('g').selectAll('rect').data(data).join('rect')
                .attr('x', bar.x).attr('y', (d) => y(d.ages))
                .attr('width', bar.w).attr('height', y.bandwidth())
                .attr('rx', 3).attr('fill', bar.color)
                .on('pointerenter pointermove', function (event, d) {
                    const [px, py] = d3.pointer(event, figure);
                    tip.show(px, py, `${bar.label}, ${d.ages} ans : ${percent(d[bar.key])}`);
                    d3.select(this).attr('opacity', 0.8);
                })
                .on('pointerleave', function () { tip.hide(); d3.select(this).attr('opacity', 1); });
        }
        // Value labels at the end of each bar
        svg.append('g').selectAll('text').data(data).join('text').attr('class', 'value-label')
            .attr('x', (d) => left(d.male) - 6).attr('y', (d) => y(d.ages) + y.bandwidth() / 2).attr('dy', '0.35em')
            .attr('text-anchor', 'end').text((d) => percent(d.male));
        svg.append('g').selectAll('text').data(data).join('text').attr('class', 'value-label')
            .attr('x', (d) => right(d.female) + 6).attr('y', (d) => y(d.ages) + y.bandwidth() / 2).attr('dy', '0.35em')
            .text((d) => percent(d.female));
        // Age groups in the centre column
        svg.append('g').selectAll('text').data(data).join('text').attr('class', 'age-label')
            .attr('x', mid).attr('y', (d) => y(d.ages) + y.bandwidth() / 2).attr('dy', '0.35em')
            .attr('text-anchor', 'middle').text((d) => d.ages);

        svg.append('text').attr('class', 'axis-title').attr('x', mid).attr('y', height - 10).attr('text-anchor', 'middle')
            .text('Part des patients (%) – tranches d’âge en années');

        dataTable(['Tranche d’âge', 'Hommes', 'Femmes'], data.map((d) => [d.ages, percent(d.male), percent(d.female)]));
    }

    /* 2. Monthly lines: time (1-12), Ventes, Stock */
    function monthly(rows) {
        const data = rows.map(([time, ventes, stock]) => ({ time: toNumber(time), Ventes: toNumber(ventes), Stock: toNumber(stock) }))
            .filter((d) => Number.isFinite(d.time) && Number.isFinite(d.Ventes) && Number.isFinite(d.Stock))
            .sort((a, b) => a.time - b.time);
        if (!data.length) return fail('Le fichier ne contient aucune ligne exploitable.');

        const width = 720;
        const height = 380;
        const m = { top: 16, right: 24, bottom: 56, left: 64 };
        const monthName = (t) => (Number.isInteger(t) && t >= 1 && t <= 12 ? MONTHS[t - 1] : number(t));

        const x = d3.scaleLinear().domain(d3.extent(data, (d) => d.time)).range([m.left, width - m.right]);
        if (x.domain()[0] === x.domain()[1]) x.domain([x.domain()[0] - 1, x.domain()[1] + 1]);
        const y = d3.scaleLinear().domain([0, d3.max(data, (d) => Math.max(d.Ventes, d.Stock)) || 1]).nice().range([height - m.bottom, m.top]);

        const series = [
            { key: 'Ventes', label: 'Réactifs consommés (ventes)', color: COLORS.brand },
            { key: 'Stock', label: 'Stock disponible', color: COLORS.slate, dash: '6 4' },
        ];
        legend(series.map((s) => ({ label: s.label, color: s.color, line: true })));
        const svg = svgFor(width, height);
        const tip = tooltip();

        svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.left},0)`)
            .call(d3.axisLeft(y).ticks(6).tickSize(-(width - m.left - m.right)).tickFormat(''));
        const months = data.map((d) => d.time).filter((t) => Number.isInteger(t));
        svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - m.bottom})`)
            .call(d3.axisBottom(x).tickValues(months.length <= 12 ? months : null).tickFormat(monthName).tickSizeOuter(0));
        svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.left},0)`)
            .call(d3.axisLeft(y).ticks(6).tickFormat(number));

        for (const s of series) {
            svg.append('path').datum(data)
                .attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2.5)
                .attr('stroke-dasharray', s.dash || null)
                .attr('d', d3.line().x((d) => x(d.time)).y((d) => y(d[s.key])));
            svg.append('g').selectAll('circle').data(data).join('circle')
                .attr('cx', (d) => x(d.time)).attr('cy', (d) => y(d[s.key])).attr('r', 4.5)
                .attr('fill', '#fff').attr('stroke', s.color).attr('stroke-width', 2)
                .on('pointerenter', function (event, d) {
                    const [px, py] = toPixels(svg, x(d.time), y(d[s.key]));
                    tip.show(px, py, `${monthName(d.time)} – ${s.label} : ${number(d[s.key])}`);
                    d3.select(this).attr('r', 6.5);
                })
                .on('pointerleave', function () { tip.hide(); d3.select(this).attr('r', 4.5); });
        }

        svg.append('text').attr('class', 'axis-title').attr('x', (m.left + width - m.right) / 2).attr('y', height - 12)
            .attr('text-anchor', 'middle').text('Mois');
        svg.append('text').attr('class', 'axis-title').attr('transform', 'rotate(-90)')
            .attr('x', -(m.top + height - m.bottom) / 2).attr('y', 16).attr('text-anchor', 'middle').text('Quantité (unités)');

        dataTable(['Mois', 'Ventes', 'Stock'], data.map((d) => [monthName(d.time), number(d.Ventes), number(d.Stock)]));
    }

    /* 3. Daily area: date (YYYY-MM-DD), value */
    function daily(rows) {
        const parse = d3.timeParse('%Y-%m-%d');
        const data = rows.map(([date, value]) => ({ date: parse(String(date).trim()), value: toNumber(value) }))
            .filter((d) => d.date && Number.isFinite(d.value))
            .sort((a, b) => a.date - b.date);
        if (!data.length) return fail('Le fichier ne contient aucune ligne exploitable.');

        const width = 720;
        const height = 380;
        const m = { top: 16, right: 24, bottom: 56, left: 64 };
        const dayFormat = d3.timeFormat('%e %B %Y');

        const x = d3.scaleTime().domain(d3.extent(data, (d) => d.date)).range([m.left, width - m.right]);
        const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.value) || 1]).nice().range([height - m.bottom, m.top]);

        legend([{ label: 'Patients accueillis', color: COLORS.brand, line: true }]);
        const svg = svgFor(width, height);
        const tip = tooltip();

        svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.left},0)`)
            .call(d3.axisLeft(y).ticks(6).tickSize(-(width - m.left - m.right)).tickFormat(''));
        svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - m.bottom})`)
            .call(d3.axisBottom(x).ticks(6).tickSizeOuter(0));
        svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.left},0)`)
            .call(d3.axisLeft(y).ticks(6).tickFormat(number));

        svg.append('path').datum(data).attr('fill', COLORS.area)
            .attr('d', d3.area().x((d) => x(d.date)).y0(y(0)).y1((d) => y(d.value)));
        svg.append('path').datum(data).attr('fill', 'none').attr('stroke', COLORS.brand).attr('stroke-width', 2)
            .attr('d', d3.line().x((d) => x(d.date)).y((d) => y(d.value)));

        // Hover: nearest day
        const focus = svg.append('g').attr('display', 'none');
        focus.append('line').attr('stroke', COLORS.brand).attr('stroke-opacity', 0.35).attr('y1', m.top).attr('y2', height - m.bottom);
        focus.append('circle').attr('r', 5).attr('fill', '#fff').attr('stroke', COLORS.brand).attr('stroke-width', 2);
        const bisect = d3.bisector((d) => d.date).center;
        svg.append('rect').attr('fill', 'transparent')
            .attr('x', m.left).attr('y', m.top).attr('width', width - m.left - m.right).attr('height', height - m.top - m.bottom)
            .on('pointermove', (event) => {
                const [mx] = d3.pointer(event);
                const d = data[bisect(data, x.invert(mx))];
                if (!d) return;
                focus.attr('display', null).attr('transform', `translate(${x(d.date)},0)`);
                focus.select('circle').attr('cy', y(d.value));
                const [px, py] = toPixels(svg, x(d.date), y(d.value));
                tip.show(px, py, `${dayFormat(d.date).trim()} : ${number(d.value)} patients`);
            })
            .on('pointerleave', () => { focus.attr('display', 'none'); tip.hide(); });

        svg.append('text').attr('class', 'axis-title').attr('x', (m.left + width - m.right) / 2).attr('y', height - 12)
            .attr('text-anchor', 'middle').text('Date');
        svg.append('text').attr('class', 'axis-title').attr('transform', 'rotate(-90)')
            .attr('x', -(m.top + height - m.bottom) / 2).attr('y', 16).attr('text-anchor', 'middle').text('Patients par jour');

        dataTable(['Date', 'Patients'], data.map((d) => [d3.timeFormat('%d/%m/%Y')(d.date), number(d.value)]));
    }

    const CHARTS = { one: pyramid, two: monthly, three: daily };
    const draw = CHARTS[figure.dataset.chart];
    if (!draw) return;

    d3.text(figure.dataset.csv)
        .then((text) => {
            const rows = d3.csvParseRows(text.replace(/^\s+/, '')).filter((r) => r.some((c) => c.trim()));
            rows.shift(); // header line (checked by the server on upload)
            status.remove();
            draw(rows);
        })
        .catch(() => fail('Impossible de charger les données de ce graphique.'));
})();
