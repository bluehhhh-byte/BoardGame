(() => {
  const grid = document.querySelector('.game-shelf-grid');
  const search = document.getElementById('game-search');
  const count = document.getElementById('game-result-count');
  const empty = document.getElementById('game-empty');
  if (!grid || !search || !count || !empty) return;

  const cards = [...grid.querySelectorAll('.shelf-card')].map((card, index) => {
    const artwork = card.querySelector('.card-art-stage');
    if (artwork) {
      const number = document.createElement('span');
      number.className = 'catalog-number';
      number.textContent = String(index + 1).padStart(2, '0');
      number.setAttribute('aria-hidden', 'true');
      artwork.append(number);
    }
    const title = card.querySelector('.card-game-title')?.textContent || '';
    const english = card.querySelector('.card-en-title')?.textContent || '';
    const specs = card.querySelector('.card-specs-row')?.textContent || '';
    const tags = card.querySelector('.card-chips-row')?.textContent || '';
    const description = card.querySelector('.card-short-desc')?.textContent || '';
    const playerText = card.querySelector('.card-specs-row span')?.textContent || '';
    const timeText = card.querySelector('.card-specs-row span:nth-child(2)')?.textContent || '';
    const numbers = [...playerText.matchAll(/\d+/g)].map(match => Number(match[0]));
    const minimum = numbers[0] || 0;
    const maximum = numbers[1] || minimum;
    const minutes = Number(timeText.match(/\d+/)?.[0] || 999);
    const controls = card.querySelector('.card-control-bar');
    if (controls) {
      const details = document.createElement('button');
      details.type = 'button';
      details.className = 'catalog-details-toggle';
      details.textContent = '자세히';
      details.setAttribute('aria-expanded', 'false');
      details.setAttribute('aria-label', `${title} 자세히 보기`);
      controls.append(details);
      details.addEventListener('click', () => {
        const expanded = card.classList.toggle('is-expanded');
        details.setAttribute('aria-expanded', String(expanded));
        details.textContent = expanded ? '접기' : '자세히';
        details.setAttribute('aria-label', `${title} ${expanded ? '접기' : '자세히 보기'}`);
      });
    }
    return {
      card,
      text: `${title} ${english} ${specs} ${tags} ${description}`.normalize('NFC').toLocaleLowerCase(),
      minimum,
      maximum,
      minutes,
      strategy: /전략|영역|추상|경매|계획/.test(`${specs} ${tags} ${description}`)
    };
  });

  let filter = 'all';
  const buttons = [...document.querySelectorAll('.catalog-filter')];
  function update() {
    const query = search.value.trim().normalize('NFC').toLocaleLowerCase();
    let visible = 0;
    for (const item of cards) {
      const matchesFilter = filter === 'all'
        || (filter === 'two' && item.minimum <= 2 && item.maximum >= 2)
        || (filter === 'group' && item.maximum >= 3)
        || (filter === 'quick' && item.minutes <= 20)
        || (filter === 'strategy' && item.strategy);
      const show = matchesFilter && (!query || item.text.includes(query));
      item.card.hidden = !show;
      if (show) visible++;
    }
    count.textContent = `${visible}개 / 전체 ${cards.length}개`;
    empty.hidden = visible !== 0;
  }
  search.addEventListener('input', update);
  for (const button of buttons) {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      for (const other of buttons) {
        const active = other === button;
        other.classList.toggle('is-active', active);
        other.setAttribute('aria-pressed', String(active));
      }
      update();
    });
  }
  update();
})();
