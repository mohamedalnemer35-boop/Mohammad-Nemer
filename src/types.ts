export interface Channel {
  id: string;
  name: string;
  url: string;
  logo?: string;
  group: string;
  categoryKey: string;
  countryCode: string;
  countryName: string;
  quality?: string;
  isCustom?: boolean;
  playlistId?: string;
  playlistName?: string;
  tvgId?: string;
  contentType?: 'live' | 'movie' | 'series';
}

export interface CustomPlaylist {
  id: string;
  name: string;
  sourceUrl?: string;
  addedAt: number;
  channelCount: number;
  type?: 'm3u' | 'xtream' | 'single';
  serverUrl?: string;
  username?: string;
  expiresAt?: string;
  status?: string;
  maxConnections?: string;
}

export interface PlayerSettings {
  defaultProxyMode: boolean;
  autoPlay: boolean;
  showChannelNumbers: boolean;
  bufferMode: 'low' | 'balanced';
}

export interface QualityLevel {
  index: number;
  height: number;
  label: string;
  bitrate: number;
}

export interface IptvServer {
  id: string;
  name: string;
  type: 'xtream' | 'm3u';
  serverUrl: string;
  isActive: boolean;
  isDefault: boolean;
  notes: string;
  ownerId: string;
}

export interface SubscriberRecord {
  id: string;
  displayName: string;
  username: string;
  loginKey: string;
  serverId: string;
  serverName: string;
  status: 'active' | 'suspended';
  expiresAt: string;
  maxDevices: number;
  phone: string;
  notes: string;
  ownerId: string;
}

export interface SubscriberLoginDoc {
  subscriberId: string;
  displayName: string;
  username: string;
  serverId: string;
  serverName: string;
  serverType: 'xtream' | 'm3u';
  serverUrl: string;
  status: 'active' | 'suspended';
  expiresAt: string;
  maxDevices: number;
  ownerId: string;
}

export type AppView = 'launcher' | 'home' | 'channels' | 'favorites' | 'history' | 'custom' | 'admin';

export interface ChannelsApiResponse {
  channels: Channel[];
  source: string;
  fetchedAt: number;
  fallback?: boolean;
}

export interface MaxPlayPanelServer {
  id: number;
  name: string;
  url: string;
  priority: number;
}

export interface MaxPlayPanelConfig {
  panelUrl: string;
  appName: string;
  theme: string;
  primaryColor: string;
  secondaryColor: string;
  focusColor: string;
  footer: string;
  logo?: string;
  background?: string;
  supportName?: string;
  supportWhatsapp?: string;
  supportTelegram?: string;
  supportText?: string;
  supportLink?: string;
  supportPhone?: string;
  supportTelegramUser?: string;
  refreshHours?: number;
  maintenance: boolean;
}

