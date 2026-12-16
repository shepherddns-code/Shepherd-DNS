/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          blue:       '#1E3A5F',
          'blue-light':'#2A5082',
          'blue-pale': '#EBF2FA',
          green:      '#6FA77A',
          'green-light':'#EDF5EE',
          gold:       '#F2B84B',
          'gold-light':'#FEF5E1',
          coral:      '#E86F61',
          'coral-light':'#FDF0EE',
        },
        surface: {
          bg:     '#F7F9FB',
          white:  '#FFFFFF',
          border: '#D9E2EC',
        },
        content: {
          primary:   '#1F2933',
          secondary: '#52616B',
          muted:     '#7B8794',
        },
        status: {
          allowed:   '#3C9A5F',
          blocked:   '#D9534F',
          scheduled: '#F2B84B',
          review:    '#7C5CC4',
          unknown:   '#7B8794',
        },
      },
      fontFamily: {
        sans: ['Nunito Sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '12px',
        btn:  '8px',
        pill: '20px',
      },
    },
  },
  plugins: [],
};
