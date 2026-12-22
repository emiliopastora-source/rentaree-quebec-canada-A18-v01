// Configuración de Karma (ng test). Ver https://karma-runner.github.io/6.4/config/configuration-file.html
//
// - En local, `npm test` abre Chrome y vuelve a pasar los tests al guardar.
// - En CI y desde un agente, `npm run test:ci` usa ChromeHeadlessCI y termina:
//   Chrome sin ventana y sin sandbox (los contenedores de CI no lo permiten).

module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine', '@angular-devkit/build-angular'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage'),
      require('@angular-devkit/build-angular/plugins/karma')
    ],
    client: {
      jasmine: {},
    },
    jasmineHtmlReporter: {
      suppressAll: true // sin trazas duplicadas
    },
    coverageReporter: {
      dir: require('path').join(__dirname, './coverage/rentaree-quebec-canada-a18-v01'),
      subdir: '.',
      reporters: [
        { type: 'html' },
        { type: 'text-summary' }
      ]
    },
    reporters: ['progress', 'kjhtml'],
    browsers: ['Chrome'],
    customLaunchers: {
      ChromeHeadlessCI: {
        base: 'ChromeHeadless',
        flags: ['--no-sandbox']
      }
    },
    restartOnFileChange: true
  });
};
