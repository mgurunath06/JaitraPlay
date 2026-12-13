import { toys } from "./learning";

function pictures(text: string) {
  return text.trim().split(/\s+/).map(entry => {
    const word = entry.match(/^[a-z-]+/)![0];
    return { word, icon: entry.slice(word.length) };
  });
}

const shortWords = pictures(`
cat🐱 sun☀ map🗺 bed🛏 cup🥤 dog🐶 hen🐔 top🔝
bat🦇 bag👜 cap🧢 hat🎩 rat🐀 mat🟫 pan🍳 man👨 van🚐 fan🪭 jam🍓 ham🍖 ram🐏 can🥫 tap🚰
pen🖊 ten🔟 red🔴 web🕸 jet🛩 leg🦵 gem💎 net🥅 bell🔔
pig🐷 lip👄 pin📌 bib👶 kid🧒 lid🫙 six6️⃣ fin🦈 zip🤐 sit🪑 win🏆
log🪵 pot🍲 mop🧹 box📦 fox🦊 rod🎣 hot🥵 dot🔵 cot🛏 hop🐇 pop🎈
mug☕ bus🚌 nut🥜 hut🛖 bug🐛 bun🍞 cut✂️ tub🛁 pup🐶 run🏃 hug🤗 jug🏺 mud🟤
frog🐸 drum🥁 crab🦀 flag🚩 swim🏊 clap👏 stop🛑 sled🛷 tent⛺ nest🪺 hand✋ lamp💡 gift🎁 milk🥛 belt🥋 desk🏫 mask😷 list📝 pond🦆 jump🤸 ant🐜 fist✊ sock🧦 duck🦆 lock🔒 rock🪨 ship🚢 fish🐟 shell🐚 chick🐥 ring💍 king🤴
`);

export const blends = [
  ..."at in up on it an us am".split(" ").map(word => ({word, icon: ""})),
  ...shortWords,
];

const extras = pictures(`
auto🛺 axe🪓 arm💪 art🎨 arch🌈 arrow🏹 air💨
ball⚽ bear🐻 bee🐝 bike🚲 boat⛵ book📕 boot🥾 bow🎀 bowl🥣 bird🐦 baby👶 blue🔵 bread🍞 bone🦴
car🚗 cake🎂 cow🐮 coin🪙 coat🧥 comb🪮 corn🌽 cube🧊 card🃏 cloud☁️ clock🕰️ crown👑
door🚪 deer🦌 dish🍽️ dice🎲 dress👗 donut🍩 drop💧
egg🥚 eye👁 ear👂 earth🌍 elf🧝 eagle🦅 eight8️⃣
fire🔥 foot🦶 fork🍴 fruit🍎 face🙂 fly🪰 feet👣 food🍱
goat🐐 gold🪙 girl👧 green🟢 glove🧤 grape🍇 game🎮
home🏠 heart❤️ hair💇 horse🐴 hole🕳️ hose🚿 house🏡
ice🧊 igloo🧊 ink🖋 insect🐛 island🏝️ ice-cream🍦
jar🫙 jeans👖 juice🧃 jeep🚙 joker🃏
key🔑 kite🪁 kiwi🥝 koala🐨 kiss💋
leaf🍃 lion🦁 lemon🍋 light💡 lime🍋 lips👄 love❤️
moon🌙 mouse🐭 mango🥭 melon🍈 mouth👄 meat🥩
nose👃 nail💅 nine9️⃣ note📝 night🌃
owl🦉 ox🐂 oil🛢️ oval🥚 open🔓 orange🍊
pear🍐 peach🍑 pizza🍕 plane✈️ panda🐼 pink🩷 plate🍽️ pie🥧 paw🐾
queen👸 quilt🛏️ quiet🤫 question❓ queue🧍🧍🧍
rose🌹 rain🌧️ rice🍚 road🛣️ rope🪢 robot🤖
star⭐ snail🐌 snake🐍 snow❄️ soap🧼 shoe👟 spoon🥄 soup🍜 seed🌱 sea🌊 seal🦭
train🚂 tree🌳 tiger🐯 taco🌮 toy🧸 tooth🦷 tea🍵 tail🐒
upside-down🙃 up⬆️ umbrella☂️ unicorn🦄 under👇 unhappy☹️
vest🦺 violin🎻 volcano🌋 vase🏺
wolf🐺 whale🐳 watch⌚ wave👋 water💧 wind🌬️ wood🪵
yarn🧶 yellow🟡 yo-yo🪀 yoga🧘 yawn🥱
zebra🦓 zero0️⃣ zoo🦒 zigzag⚡
wax🕯️ mix🥣
`);

const icons = new Map([...shortWords, ...extras, ...toys].map(({word, icon}) => [word, icon]));
export const builderWords = [...icons.keys()].filter(word => word.length <= 5 && !word.includes("-"));

export function nextWord(history: string[]) {
  const word = builderWords.find(w => !history.includes(w)) ??
    builderWords.reduce((a,b) => history.indexOf(a) > history.indexOf(b) ? a : b);
  return {word, icon: icons.get(word)};
}

export const letterItems = [...icons].flatMap(([word, icon]) => {
  const letters = word.endsWith("x") ? [word[0], "x"] : [word[0]];
  return letters.map(letter => ({
    key: letter + "/" + word, kind: letter, object: word, level: 1, icon,
  }));
});

// Keep multi-letter initials like "sh" out of single-letter sound questions.
export const soundItems = letterItems.filter(({object}) => !/^(sh|ch|th|wh|ph|kn|unicorn|eye|eight)/.test(object));
