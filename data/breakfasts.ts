export type BreakfastFormat = 'video' | 'text' | 'both';

export type BreakfastItem = {
  id: string;
  title: string;
  date: string;
  formattedDate: string;
  duration: string;
  readTime: string;
  format: BreakfastFormat;
  image?: import('react-native').ImageSourcePropType;
  readingImage?: import('react-native').ImageSourcePropType;
  scriptureRef: string;
  scriptureText: string;
  author: string;
  tags: string[];
  summary: string;
  text: string;
  prayer: string;
  videoDurationSeconds: number;
  publishedOn?: string;
  thumbnailUrl?: string;
  coverUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  pdfUrl?: string;
  localVideoUri?: string;
};
