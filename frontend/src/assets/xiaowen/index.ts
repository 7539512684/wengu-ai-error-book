// 小温品牌形象资源映射：语义化名称 → 网页优化后的图片。
// 原始设计稿（PNG，1536/1792 宽）归档在 design/source/xiaowen/。
// logo 与 login 直接复用登录页已在使用的 wengu 目录资源，避免重复打包。
import logo from '../wengu/logo.webp';
import login from '../wengu/login-illustration.webp';
import defaultImage from './default.webp';
import homeReview from './home-review.webp';
import assistantAvatar from './assistant-avatar.webp';
import assistantAvatarWave from './assistant-avatar-wave.webp';
import chatWelcome from './chat-welcome.webp';
import welcome from './welcome.webp';
import holdingBook from './holding-book.webp';
import search from './search.webp';
import correcting from './correcting.webp';
import encourage from './encourage.webp';
import celebrate from './celebrate.webp';
import thinking from './thinking.webp';
import rest from './rest.webp';
import reading from './reading.webp';

export const xiaowenAssets = {
  logo,
  login,
  default: defaultImage,
  homeReview,
  assistantAvatar,
  assistantAvatarWave,
  chatWelcome,
  welcome,
  holdingBook,
  search,
  correcting,
  encourage,
  celebrate,
  thinking,
  rest,
  reading,
} as const;

export type XiaowenName = keyof typeof xiaowenAssets;

// 优化后图片的原始尺寸，用作 <img> 的 width/height，避免加载时布局抖动。
export const xiaowenSizes: Record<XiaowenName, readonly [number, number]> = {
  logo: [1087, 787],
  login: [1235, 911],
  default: [512, 490],
  homeReview: [512, 504],
  assistantAvatar: [512, 488],
  assistantAvatarWave: [512, 488],
  chatWelcome: [512, 447],
  welcome: [512, 489],
  holdingBook: [512, 511],
  search: [512, 495],
  correcting: [509, 512],
  encourage: [512, 491],
  celebrate: [512, 446],
  thinking: [512, 476],
  rest: [512, 446],
  reading: [512, 464],
};

export function xiaowenAsset(name: XiaowenName) {
  return xiaowenAssets[name];
}
