import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

addons.setConfig({
  theme: create({
    base: 'light',
    brandTitle: 'LineGloss UI',
    brandUrl: '/guide/design-system',
    brandTarget: '_blank',
    colorPrimary: '#4151c8',
    colorSecondary: '#3343b3',
  }),
})
