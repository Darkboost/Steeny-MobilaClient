interface Period {
  /** First hour of the day the greeting applies to. */
  from: number;
  title: string;
  lines: string[];
}

const NIGHT: Period = {
  from: 23,
  title: 'Доброй ночи',
  lines: [
    'Не засиживайтесь слишком долго',
    'Пусть ночь будет спокойной',
    'Сладких снов под любимые мелодии',
  ],
};

const PERIODS: Period[] = [
  NIGHT,
  {
    from: 17,
    title: 'Добрый вечер',
    lines: [
      'Думаю, ваш вечер удался',
      'Самое время расслабиться под музыку',
      'Хорошего вечера и приятных треков',
    ],
  },
  {
    from: 12,
    title: 'Добрый день',
    lines: [
      'Думаю, ваш день удался',
      'Пусть всё идёт по плану',
      'Хорошего дня и приятного прослушивания',
    ],
  },
  {
    from: 5,
    title: 'Доброе утро',
    lines: [
      'Пусть день начнётся с любимой музыки',
      'Хорошего вам утра и заряда энергии',
      'Желаем продуктивного дня',
    ],
  },
];

/** Greeting for the hour, with one of its lines picked at random. */
export function greetingFor(now: Date): { title: string; subtitle: string } {
  const hour = now.getHours();
  const { title, lines } = PERIODS.find(({ from }) => hour >= from) ?? NIGHT;
  return { title, subtitle: lines[Math.floor(Math.random() * lines.length)] };
}
