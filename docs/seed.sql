-- ══════════════════════════════════════════════════════════════
-- ShepherdDNS — Seed Data
-- Run AFTER schema.sql and rls.sql
-- This seeds global services (tenant_id IS NULL) visible to all families
-- ══════════════════════════════════════════════════════════════

-- ── Insert global services ─────────────────────────────────────

INSERT INTO services (id, tenant_id, name, category, maturity_level, description, source, confidence) VALUES
-- Streaming
('10000000-0000-0000-0000-000000000001', NULL, 'Netflix',        'streaming',    3, 'Netflix streaming service',              'system', 1.0),
('10000000-0000-0000-0000-000000000002', NULL, 'Disney Plus',    'streaming',    2, 'Disney+ family streaming',               'system', 1.0),
('10000000-0000-0000-0000-000000000003', NULL, 'Hulu',           'streaming',    3, 'Hulu streaming service',                 'system', 1.0),
('10000000-0000-0000-0000-000000000004', NULL, 'Prime Video',    'streaming',    3, 'Amazon Prime Video',                     'system', 1.0),
('10000000-0000-0000-0000-000000000005', NULL, 'Max',            'streaming',    4, 'Max (HBO) streaming service',            'system', 1.0),
('10000000-0000-0000-0000-000000000006', NULL, 'Peacock',        'streaming',    3, 'NBC Peacock streaming service',          'system', 1.0),
('10000000-0000-0000-0000-000000000007', NULL, 'Apple TV Plus',  'streaming',    3, 'Apple TV+ streaming service',            'system', 1.0),
('10000000-0000-0000-0000-000000000008', NULL, 'Paramount Plus', 'streaming',    3, 'Paramount+ streaming service',           'system', 1.0),

-- Video
('10000000-0000-0000-0000-000000000010', NULL, 'YouTube',        'video',        4, 'YouTube — unrestricted video platform',  'system', 1.0),
('10000000-0000-0000-0000-000000000011', NULL, 'YouTube Kids',   'video',        2, 'YouTube Kids — child-safe videos',       'system', 1.0),
('10000000-0000-0000-0000-000000000012', NULL, 'Twitch',         'streaming',    4, 'Twitch live streaming',                  'system', 1.0),
('10000000-0000-0000-0000-000000000013', NULL, 'TikTok',         'social_media', 4, 'TikTok short-form video',                'system', 1.0),

-- Social media
('10000000-0000-0000-0000-000000000020', NULL, 'Instagram',      'social_media', 4, 'Instagram photo and video sharing',      'system', 1.0),
('10000000-0000-0000-0000-000000000021', NULL, 'Snapchat',       'social_media', 4, 'Snapchat ephemeral messaging',           'system', 1.0),
('10000000-0000-0000-0000-000000000022', NULL, 'Facebook',       'social_media', 4, 'Facebook social network',                'system', 1.0),
('10000000-0000-0000-0000-000000000023', NULL, 'X (Twitter)',    'social_media', 4, 'X (formerly Twitter)',                   'system', 1.0),
('10000000-0000-0000-0000-000000000024', NULL, 'Reddit',         'social_media', 4, 'Reddit discussion platform',             'system', 1.0),
('10000000-0000-0000-0000-000000000025', NULL, 'Pinterest',      'social_media', 3, 'Pinterest image discovery',              'system', 1.0),
('10000000-0000-0000-0000-000000000026', NULL, 'BeReal',         'social_media', 4, 'BeReal photo sharing app',               'system', 1.0),

-- Chat / Communication
('10000000-0000-0000-0000-000000000030', NULL, 'Discord',        'chat',         4, 'Discord voice and text chat',            'system', 1.0),
('10000000-0000-0000-0000-000000000031', NULL, 'WhatsApp',       'chat',         3, 'WhatsApp messaging',                     'system', 1.0),
('10000000-0000-0000-0000-000000000032', NULL, 'Telegram',       'chat',         4, 'Telegram messaging',                     'system', 1.0),

-- Gaming
('10000000-0000-0000-0000-000000000040', NULL, 'Roblox',         'gaming',       3, 'Roblox gaming platform',                 'system', 1.0),
('10000000-0000-0000-0000-000000000041', NULL, 'Minecraft',      'gaming',       2, 'Minecraft game',                         'system', 1.0),
('10000000-0000-0000-0000-000000000042', NULL, 'Fortnite',       'gaming',       3, 'Fortnite battle royale',                 'system', 1.0),
('10000000-0000-0000-0000-000000000043', NULL, 'Steam',          'gaming',       4, 'Steam PC gaming platform',               'system', 1.0),
('10000000-0000-0000-0000-000000000044', NULL, 'Epic Games',     'gaming',       3, 'Epic Games launcher',                    'system', 1.0),
('10000000-0000-0000-0000-000000000045', NULL, 'Xbox Live',      'gaming',       3, 'Xbox Live gaming network',               'system', 1.0),
('10000000-0000-0000-0000-000000000046', NULL, 'PlayStation',    'gaming',       3, 'PlayStation Network',                    'system', 1.0),
('10000000-0000-0000-0000-000000000047', NULL, 'Nintendo',       'gaming',       2, 'Nintendo online services',               'system', 1.0),

-- Music
('10000000-0000-0000-0000-000000000050', NULL, 'Spotify',        'music',        2, 'Spotify music streaming',                'system', 1.0),
('10000000-0000-0000-0000-000000000051', NULL, 'Apple Music',    'music',        2, 'Apple Music streaming',                  'system', 1.0),
('10000000-0000-0000-0000-000000000052', NULL, 'SoundCloud',     'music',        3, 'SoundCloud music platform',              'system', 1.0),

-- Education / Productivity
('10000000-0000-0000-0000-000000000060', NULL, 'Google Classroom','education',   0, 'Google Classroom school platform',       'system', 1.0),
('10000000-0000-0000-0000-000000000061', NULL, 'Khan Academy',   'education',    0, 'Khan Academy educational platform',      'system', 1.0),
('10000000-0000-0000-0000-000000000062', NULL, 'Duolingo',       'education',    0, 'Duolingo language learning',             'system', 1.0),

-- Search / Core
('10000000-0000-0000-0000-000000000070', NULL, 'Google Search',  'search',       1, 'Google Search and services',             'system', 1.0),
('10000000-0000-0000-0000-000000000071', NULL, 'Apple / iCloud', 'essential',    0, 'Apple device services and iCloud',       'system', 1.0),
('10000000-0000-0000-0000-000000000072', NULL, 'Microsoft',      'essential',    0, 'Microsoft services and Windows Update',  'system', 1.0),
('10000000-0000-0000-0000-000000000073', NULL, 'Gmail',          'communication',1, 'Gmail email service',                    'system', 1.0),

-- Shopping
('10000000-0000-0000-0000-000000000080', NULL, 'Amazon',         'shopping',     2, 'Amazon shopping and services',           'system', 1.0),

-- High-risk / Block by default
('10000000-0000-0000-0000-000000000090', NULL, 'Adult Content',  'adult',        5, 'Adult and pornographic content',         'system', 1.0),
('10000000-0000-0000-0000-000000000091', NULL, 'Gambling',       'gambling',     5, 'Online gambling and betting sites',      'system', 1.0),
('10000000-0000-0000-0000-000000000092', NULL, 'Malware/Phishing','malware',     5, 'Malware, phishing, and malicious sites', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', NULL, 'VPN/Proxy',      'vpn',          5, 'VPN, proxy, and anonymizer services',    'system', 1.0);

-- ── Service domains ────────────────────────────────────────────

INSERT INTO service_domains (service_id, domain_pattern, match_type, source, confidence) VALUES
-- Netflix
('10000000-0000-0000-0000-000000000001', '*.netflix.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflxvideo.net',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflximg.net',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000001', '*.nflxext.com',         'wildcard', 'system', 1.0),

-- Disney Plus
('10000000-0000-0000-0000-000000000002', '*.disneyplus.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000002', '*.dssott.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000002', '*.bamgrid.com',         'wildcard', 'system', 1.0),

-- Hulu
('10000000-0000-0000-0000-000000000003', '*.hulu.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000003', '*.hulustream.com',      'wildcard', 'system', 1.0),

-- Prime Video
('10000000-0000-0000-0000-000000000004', '*.primevideo.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000004', '*.amazonaws.com',       'wildcard', 'system', 0.7),
('10000000-0000-0000-0000-000000000004', 'atv-ps.amazon.com',     'exact',    'system', 1.0),

-- Max (HBO)
('10000000-0000-0000-0000-000000000005', '*.max.com',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000005', '*.hbomax.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000005', '*.warnermedia.com',     'wildcard', 'system', 0.8),

-- Peacock
('10000000-0000-0000-0000-000000000006', '*.peacocktv.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000006', '*.nbcuni.com',          'wildcard', 'system', 0.8),

-- YouTube
('10000000-0000-0000-0000-000000000010', '*.youtube.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.googlevideo.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.ytimg.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000010', '*.yt3.ggpht.com',       'wildcard', 'system', 1.0),

-- YouTube Kids
('10000000-0000-0000-0000-000000000011', 'youtubekids.com',       'exact',    'system', 1.0),
('10000000-0000-0000-0000-000000000011', '*.youtubekids.com',     'wildcard', 'system', 1.0),

-- Twitch
('10000000-0000-0000-0000-000000000012', '*.twitch.tv',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000012', '*.twitchsvc.net',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000012', '*.jtvnw.net',           'wildcard', 'system', 1.0),

-- TikTok
('10000000-0000-0000-0000-000000000013', '*.tiktok.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.tiktokv.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.tiktokcdn.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.musical.ly',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000013', '*.byteoversea.com',     'wildcard', 'system', 1.0),

-- Instagram
('10000000-0000-0000-0000-000000000020', '*.instagram.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000020', '*.cdninstagram.com',    'wildcard', 'system', 1.0),

-- Snapchat
('10000000-0000-0000-0000-000000000021', '*.snapchat.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000021', '*.sc-cdn.net',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000021', '*.snap.com',            'wildcard', 'system', 1.0),

-- Facebook
('10000000-0000-0000-0000-000000000022', '*.facebook.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000022', '*.fbcdn.net',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000022', '*.messenger.com',       'wildcard', 'system', 1.0),

-- X / Twitter
('10000000-0000-0000-0000-000000000023', '*.twitter.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000023', '*.x.com',               'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000023', '*.twimg.com',           'wildcard', 'system', 1.0),

-- Reddit
('10000000-0000-0000-0000-000000000024', '*.reddit.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redd.it',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redditmedia.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000024', '*.redditstatic.com',    'wildcard', 'system', 1.0),

-- Discord
('10000000-0000-0000-0000-000000000030', '*.discord.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discordapp.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discordapp.net',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000030', '*.discord.gg',          'wildcard', 'system', 1.0),

-- Roblox
('10000000-0000-0000-0000-000000000040', '*.roblox.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000040', '*.rbxcdn.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000040', '*.robloxlabs.com',      'wildcard', 'system', 1.0),

-- Fortnite / Epic
('10000000-0000-0000-0000-000000000042', '*.epicgames.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000042', '*.fortnite.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000044', '*.epicgames.com',       'wildcard', 'system', 1.0),

-- Steam
('10000000-0000-0000-0000-000000000043', '*.steampowered.com',    'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.steamcontent.com',    'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.steamstatic.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000043', '*.valvesoftware.com',   'wildcard', 'system', 1.0),

-- Xbox
('10000000-0000-0000-0000-000000000045', '*.xboxlive.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000045', '*.xbox.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000045', '*.xboxservices.com',    'wildcard', 'system', 1.0),

-- PlayStation
('10000000-0000-0000-0000-000000000046', '*.playstation.net',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000046', '*.playstation.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000046', '*.sonyentertainmentnetwork.com','wildcard','system',1.0),

-- Nintendo
('10000000-0000-0000-0000-000000000047', '*.nintendo.net',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000047', '*.nintendo.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000047', '*.nintendowifi.net',    'wildcard', 'system', 1.0),

-- Spotify
('10000000-0000-0000-0000-000000000050', '*.spotify.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000050', '*.scdn.co',             'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000050', '*.spotifycdn.com',      'wildcard', 'system', 1.0),

-- Apple Music / iCloud
('10000000-0000-0000-0000-000000000051', '*.music.apple.com',     'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.apple.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.icloud.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.mzstatic.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000071', '*.itunes.apple.com',    'wildcard', 'system', 1.0),

-- Google / Google Classroom
('10000000-0000-0000-0000-000000000060', '*.classroom.google.com','wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000060', '*.classroom.googleapis.com','wildcard','system',1.0),
('10000000-0000-0000-0000-000000000070', '*.google.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000070', '*.googleapis.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000070', '*.gstatic.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000073', '*.gmail.com',           'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000073', 'mail.google.com',       'exact',    'system', 1.0),

-- Microsoft
('10000000-0000-0000-0000-000000000072', '*.microsoft.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.windowsupdate.com',   'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.live.com',            'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000072', '*.microsoftonline.com', 'wildcard', 'system', 1.0),

-- Amazon
('10000000-0000-0000-0000-000000000080', '*.amazon.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000080', '*.amazon.co.uk',        'wildcard', 'system', 1.0),

-- Adult content blocklists (representative domains — real deployments use full lists)
('10000000-0000-0000-0000-000000000090', '*.pornhub.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.xvideos.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.xhamster.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.onlyfans.com',        'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000090', '*.redtube.com',         'wildcard', 'system', 1.0),

-- Gambling
('10000000-0000-0000-0000-000000000091', '*.draftkings.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.fanduel.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.betmgm.com',          'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.pokerstars.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000091', '*.caesarsonline.com',   'wildcard', 'system', 1.0),

-- VPN / Proxy bypass
('10000000-0000-0000-0000-000000000093', '*.nordvpn.com',         'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.expressvpn.com',      'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.surfshark.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.cyberghostvpn.com',   'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.hidemyass.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.protonvpn.com',       'wildcard', 'system', 1.0),
('10000000-0000-0000-0000-000000000093', '*.torproject.org',      'wildcard', 'system', 1.0);

-- ── Risk tags ──────────────────────────────────────────────────

INSERT INTO service_risk_tags (service_id, risk_tag) VALUES
-- Streaming
('10000000-0000-0000-0000-000000000001', 'streaming'),
('10000000-0000-0000-0000-000000000001', 'mature_content'),
('10000000-0000-0000-0000-000000000002', 'streaming'),
('10000000-0000-0000-0000-000000000003', 'streaming'),
('10000000-0000-0000-0000-000000000003', 'mature_content'),
('10000000-0000-0000-0000-000000000005', 'streaming'),
('10000000-0000-0000-0000-000000000005', 'mature_content'),
('10000000-0000-0000-0000-000000000005', 'violence'),
-- YouTube
('10000000-0000-0000-0000-000000000010', 'video'),
('10000000-0000-0000-0000-000000000010', 'user_generated_content'),
('10000000-0000-0000-0000-000000000010', 'addictive_design'),
('10000000-0000-0000-0000-000000000010', 'mature_content'),
-- TikTok
('10000000-0000-0000-0000-000000000013', 'social_media'),
('10000000-0000-0000-0000-000000000013', 'video'),
('10000000-0000-0000-0000-000000000013', 'addictive_design'),
('10000000-0000-0000-0000-000000000013', 'mature_content'),
('10000000-0000-0000-0000-000000000013', 'user_generated_content'),
-- Twitch
('10000000-0000-0000-0000-000000000012', 'streaming'),
('10000000-0000-0000-0000-000000000012', 'video'),
('10000000-0000-0000-0000-000000000012', 'chat'),
('10000000-0000-0000-0000-000000000012', 'mature_content'),
-- Social media
('10000000-0000-0000-0000-000000000020', 'social_media'),
('10000000-0000-0000-0000-000000000020', 'user_generated_content'),
('10000000-0000-0000-0000-000000000021', 'social_media'),
('10000000-0000-0000-0000-000000000021', 'chat'),
('10000000-0000-0000-0000-000000000022', 'social_media'),
('10000000-0000-0000-0000-000000000022', 'addictive_design'),
('10000000-0000-0000-0000-000000000023', 'social_media'),
('10000000-0000-0000-0000-000000000023', 'mature_content'),
('10000000-0000-0000-0000-000000000024', 'social_media'),
('10000000-0000-0000-0000-000000000024', 'user_generated_content'),
('10000000-0000-0000-0000-000000000024', 'mature_content'),
-- Discord
('10000000-0000-0000-0000-000000000030', 'chat'),
('10000000-0000-0000-0000-000000000030', 'social_media'),
('10000000-0000-0000-0000-000000000030', 'mature_content'),
('10000000-0000-0000-0000-000000000030', 'user_generated_content'),
-- Gaming
('10000000-0000-0000-0000-000000000040', 'gaming'),
('10000000-0000-0000-0000-000000000040', 'chat'),
('10000000-0000-0000-0000-000000000040', 'user_generated_content'),
('10000000-0000-0000-0000-000000000040', 'addictive_design'),
('10000000-0000-0000-0000-000000000042', 'gaming'),
('10000000-0000-0000-0000-000000000042', 'violence'),
('10000000-0000-0000-0000-000000000043', 'gaming'),
('10000000-0000-0000-0000-000000000043', 'mature_content'),
('10000000-0000-0000-0000-000000000045', 'gaming'),
('10000000-0000-0000-0000-000000000045', 'chat'),
('10000000-0000-0000-0000-000000000046', 'gaming'),
('10000000-0000-0000-0000-000000000046', 'chat'),
-- High risk
('10000000-0000-0000-0000-000000000090', 'adult'),
('10000000-0000-0000-0000-000000000091', 'gambling'),
('10000000-0000-0000-0000-000000000092', 'malware'),
('10000000-0000-0000-0000-000000000092', 'phishing'),
('10000000-0000-0000-0000-000000000093', 'vpn'),
('10000000-0000-0000-0000-000000000093', 'proxy'),
('10000000-0000-0000-0000-000000000093', 'anonymizer');
