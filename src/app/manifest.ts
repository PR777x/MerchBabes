import type { MetadataRoute } from 'next';

/** Lets Android "Add to home screen" install MerchBabes like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MerchBabes',
    short_name: 'MerchBabes',
    description: 'Fans grab concert merch for fans.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0c0c0c',
    theme_color: '#0c0c0c',
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png' },
    ],
  };
}
