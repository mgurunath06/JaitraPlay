import { pick, recent, shown } from "./learning";
import { blends, letterItems, soundItems } from "./pictureWords";
import type { GeneratedQuestion, QuestionRequest } from "../../../../packages/contracts/src";

export type TapMode = "abc_letters" | "abc_sounds" | "abc_blend";

const blendItems = blends.map(({word, icon}) => ({
  key: word + "/", kind: word, object: word, level: 1, icon,
}));

function parts(word: string) {
  return word.match(/ch|sh|ck|ng|ll|./g)!;
}

function question(activityId: TapMode, prompt: string, hint: string, values: string[], answer: string, explanation: string): GeneratedQuestion {
  return {
    activityId,
    prompt,
    hint,
    choices: values.map(value => ({ value: value.toLowerCase(), label: value, color: null })),
    answer: answer.toLowerCase(),
    explanation,
    provider: "local",
    kind: "quiz",
  };
}

function shuffleChoices(question: GeneratedQuestion): GeneratedQuestion {
  const choices = [...question.choices];
  for (let index = choices.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [choices[index], choices[swap]] = [choices[swap], choices[index]];
  }
  return { ...question, choices };
}

export async function getAbcQuestion(activityId: string, _request: QuestionRequest): Promise<GeneratedQuestion> {
  if (activityId !== "abc_letters" && activityId !== "abc_sounds" && activityId !== "abc_blend") {
    throw new Error("Unsupported ABC activity");
  }
  const blend = activityId === "abc_blend";
  const pool = blend ? blendItems : activityId === "abc_sounds" ? soundItems : letterItems;
  const seen = recent(activityId);
  const item = pick(pool, seen, 1);
  const {kind: answer, object: word, icon} = item;
  const upper = !blend && Math.random() < 0.5;
  const display = (value: string) => upper ? value.toUpperCase() : value;
  const others = (blend ? blends.map(b => b.word) : [..."abcdefghijklmnopqrstuvwxyz"])
    .filter(value => value !== answer && !["ck","kc","gj","jg"].includes(answer + value));
  const values = [display(answer)];
  while (values.length < 4) values.push(display(others.splice(Math.floor(Math.random()*others.length), 1)[0]));

  const letter = display(answer);
  const position = answer === "x" ? "last" : "first";
  const sounds = parts(word).join("…");
  const result = shuffleChoices(blend ? question(
    activityId, `Blend ${sounds}. Which word do you make? ${icon}`,
    `Say each sound slowly: ${sounds}.`, values, answer, `${sounds} makes ${word}.`,
  ) : question(
    activityId,
    activityId === "abc_letters" ? `Tap the letter ${letter}. ${icon} ${word}`
      : `Which letter makes the ${position} sound? ${icon} ${word}`,
    `Look for ${letter}.`, values, answer, `${letter} is the ${position} letter in ${word}.`,
  ));
  result.visit = shown(activityId, item.key).token;
  return result;
}

export function abcQuestionSpeech(question: GeneratedQuestion): string {
  const word = question.prompt.split(" ").at(-1);
  if (question.activityId === "abc_letters") return `Find the letter ${question.answer.toUpperCase()} in ${word}.`;
  if (question.activityId === "abc_sounds") return `${word}. Which letter makes the ${question.answer === "x" ? "last" : "first"} sound in ${word}?`;
  return `${parts(question.answer).join(" ... ")} ... ${question.answer}.`;
}
