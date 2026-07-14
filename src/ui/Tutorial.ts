/**
 * 简单新手引导：仅第 1 关（tutorial）弹出分步说明
 */

export type TutorialStepId = 'welcome' | 'select' | 'place' | 'match' | 'done';

const STEPS: {
  id: TutorialStepId;
  title: string;
  body: string;
  cta: string;
}[] = [
  {
    id: 'welcome',
    title: '欢迎来到 UNO 拼图',
    body: '灰色格子是目标形状。用出牌把它们全部填满就过关。',
    cta: '下一步',
  },
  {
    id: 'select',
    title: '① 选手牌',
    body: '点选下方任意一张手牌（再点一次可取消）。',
    cta: '下一步',
  },
  {
    id: 'place',
    title: '② 点到棋盘上',
    body: '有黄色高亮的格子可以放。点合法格即可落子。',
    cta: '下一步',
  },
  {
    id: 'match',
    title: '③ 匹配邻居',
    body: '新牌必须和所有相邻的已有牌「同色或同点数」至少满足一项。',
    cta: '开始玩',
  },
];

export class TutorialCoach {
  private root: HTMLDivElement;
  private stepIndex = 0;
  private active = false;
  private onFinished?: () => void;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'tutorial-coach hidden';
    this.root.innerHTML = `
      <div class="tutorial-card" role="dialog" aria-modal="true">
        <div class="tutorial-kicker">新手引导</div>
        <h3 class="tutorial-title"></h3>
        <p class="tutorial-body"></p>
        <div class="tutorial-dots"></div>
        <div class="tutorial-actions">
          <button type="button" class="tutorial-skip">跳过</button>
          <button type="button" class="tutorial-next">下一步</button>
        </div>
      </div>
    `;
    document.getElementById('hud')?.appendChild(this.root);

    this.root.querySelector('.tutorial-next')!.addEventListener('click', () => {
      this.next();
    });
    this.root.querySelector('.tutorial-skip')!.addEventListener('click', () => {
      this.finish();
    });
  }

  /** 是否应在本关展示引导 */
  shouldShow(isTutorialStage: boolean): boolean {
    return isTutorialStage;
  }

  start(onFinished?: () => void) {
    this.onFinished = onFinished;
    this.stepIndex = 0;
    this.active = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  isActive() {
    return this.active;
  }

  private next() {
    if (this.stepIndex >= STEPS.length - 1) {
      this.finish();
      return;
    }
    this.stepIndex += 1;
    this.render();
  }

  private finish() {
    this.active = false;
    this.root.classList.add('hidden');
    this.onFinished?.();
  }

  private render() {
    const step = STEPS[this.stepIndex]!;
    this.root.querySelector('.tutorial-title')!.textContent = step.title;
    this.root.querySelector('.tutorial-body')!.textContent = step.body;
    const nextBtn = this.root.querySelector('.tutorial-next') as HTMLButtonElement;
    nextBtn.textContent = step.cta;

    const dots = this.root.querySelector('.tutorial-dots')!;
    dots.innerHTML = STEPS.map(
      (_, i) =>
        `<span class="tutorial-dot${i === this.stepIndex ? ' on' : ''}"></span>`,
    ).join('');
  }
}
