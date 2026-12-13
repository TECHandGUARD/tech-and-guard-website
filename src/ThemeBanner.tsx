export type Banner = {headline:string; palette:'classic'|'midnight'};
export const defaultBanner:Banner = {headline:'Better gear for every day.',palette:'classic'};

export function bannerStyle(palette:Banner['palette']) {
 return palette === 'midnight' ? {background:'#102436',color:'#fff'} : undefined;
}
