// レシピと、ガイドの進み方。画面も ECS も知らない。
export type Step = {
  title: string;
  body: string;
  /** この step で使う材料の番号 */
  uses: number[];
  /** タイマーの秒数。無ければタイマーを出さない */
  timer?: number;
};

export type Recipe = {
  title: string;
  about: string;
  ingredients: { name: string; amount: string }[];
  steps: Step[];
};

export const recipe: Recipe = {
  title: "Oyakodon",
  about: "Chicken and egg rice bowl. Serves 2, about 20 minutes.",
  ingredients: [
    { name: "Chicken thigh", amount: "250 g" },
    { name: "Onion", amount: "1/2" },
    { name: "Eggs", amount: "3" },
    { name: "Dashi", amount: "150 ml" },
    { name: "Soy sauce", amount: "2 tbsp" },
    { name: "Mirin", amount: "2 tbsp" },
    { name: "Sugar", amount: "1 tsp" },
    { name: "Cooked rice", amount: "2 bowls" },
  ],
  steps: [
    {
      title: "Slice and cut",
      body: "Slice the onion thinly. Cut the chicken into bite-size pieces.",
      uses: [0, 1],
    },
    {
      title: "Make the sauce",
      body: "Bring the dashi, soy sauce, mirin and sugar to a simmer in a small pan.",
      uses: [3, 4, 5, 6],
    },
    {
      title: "Simmer the chicken",
      body: "Add the onion and chicken. Simmer over medium heat until cooked through.",
      uses: [0, 1],
      timer: 300,
    },
    {
      title: "Add the eggs",
      body: "Beat the eggs lightly and pour them in a circle. Cover until just set.",
      uses: [2],
      timer: 60,
    },
    {
      title: "Serve",
      body: "Slide everything over a bowl of hot rice.",
      uses: [7],
    },
  ],
};

/** ガイドの今いる所。材料の確認、step の番号、出来上がりの順に進む。 */
export const INGREDIENTS = -1;
export const doneAt = (r: Recipe) => r.steps.length;

export const clamp = (r: Recipe, at: number) =>
  Math.min(Math.max(at, INGREDIENTS), doneAt(r));

export const stepAt = (r: Recipe, at: number): Step | undefined => r.steps[at];

export const clock = (seconds: number) => {
  const left = Math.ceil(seconds);
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
};
