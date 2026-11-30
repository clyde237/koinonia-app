/** Ressources visuelles locales utilisées par l'accueil et les méditations. */
export const homeImages = {
  dawn: require('../assets/home/dawn-mountains.jpg'),
  rest: require('../assets/home/quiet-morning.jpg'),
  bible: require('../assets/home/open-bible.jpg'),
  community: require('../assets/home/community.jpg'),
  prayer: require('../assets/home/prayer-hands.jpg'),
  candle: require('../assets/home/candle.jpg'),
};

export type Breakfast = {
  id: string;
  title: string;
  duration: string;
  image?: any;
  format: 'video' | 'text' | 'both';
  text: string;
};
