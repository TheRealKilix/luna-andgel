'use strict';

(function (root, factory) {
  const config = factory();
  if (typeof module === 'object' && module.exports) module.exports = config;
  if (root) root.LunaNotificationConfig = config;
})(typeof globalThis === 'undefined' ? null : globalThis, function () {
  const categories = {
    message: { channelId: 'luna_messages', body: 'Nouveau message' },
    voice: { channelId: 'luna_messages', body: 'Nouveau message vocal' },
    affection: { channelId: 'luna_affection', body: 'Un cœur ou un câlin t’attend' },
    reaction: { channelId: 'luna_messages', body: 'Nouvelle réaction' },
    date: { channelId: 'luna_shared', body: 'Une date importante a changé' },
    game: { channelId: 'luna_shared', body: 'Une invitation à jouer t’attend' }
  };

  function channelForCategory(category) {
    return categories[category]?.channelId || categories.message.channelId;
  }

  function channels() {
    return [
      {
        id: 'luna_messages',
        name: 'Messages',
        description: 'Messages et réactions Luna & Andgel',
        importance: 4,
        visibility: 0,
        lights: true,
        lightColor: '#D6A8FF',
        vibration: true
      },
      {
        id: 'luna_affection',
        name: 'Cœurs et câlins',
        description: 'Vibrations dédiées aux cœurs et câlins reçus',
        importance: 4,
        visibility: 0,
        lights: true,
        lightColor: '#FF9FC3',
        vibration: true
      },
      {
        id: 'luna_shared',
        name: 'Notre espace',
        description: 'Dates importantes et invitations aux jeux',
        importance: 3,
        visibility: 0,
        lights: true,
        lightColor: '#D6A8FF',
        vibration: true
      }
    ];
  }

  function pushPayload(category) {
    const value = categories[category];
    if (!value) return null;
    return {
      notification: { title: 'Luna & Andgel', body: value.body },
      data: { category },
      android: { priority: 'high', notification: { channelId: value.channelId } }
    };
  }

  return { categories, channelForCategory, channels, pushPayload };
});
