import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { urlRecorrido } from './recorridos';
import { SafeTourUrlPipe } from './safe-url.pipe';

/** Recorridos 3D: una sola regla para guardar (escáner) y para pintar (pipe). */
describe('urlRecorrido', () => {
  it('acepta los tres sitios y sus subdominios, en https', () => {
    for (const url of [
      'https://my.matterport.com/show/?m=abc123',
      'https://matterport.com/discover/space/abc',
      'https://kuula.co/share/collection/7abc',
      'https://poly.cam/capture/abc',
      'https://www.poly.cam/capture/abc',
    ]) {
      expect(urlRecorrido(url)).withContext(url).toBe(url);
    }
  });

  it('quita los espacios de alrededor', () => {
    expect(urlRecorrido('  https://kuula.co/share/x  ')).toBe('https://kuula.co/share/x');
  });

  it('rechaza otros protocolos aunque el host sea uno permitido', () => {
    for (const url of [
      // Un iframe con esta URL ejecutaría código con el origen de la página.
      'javascript://matterport.com/%0aalert(document.domain)',
      'http://my.matterport.com/show/?m=abc',
      'data://kuula.co/x',
      'ftp://poly.cam/x',
    ]) {
      expect(urlRecorrido(url)).withContext(url).toBeNull();
    }
  });

  it('rechaza hosts que solo se parecen', () => {
    for (const url of [
      'https://evilmatterport.com/show/?m=abc',
      'https://matterport.com.evil.example/show',
      'https://kuula.co.evil.example/',
      'https://example.com/?u=https://my.matterport.com/',
    ]) {
      expect(urlRecorrido(url)).withContext(url).toBeNull();
    }
  });

  it('rechaza URLs con usuario o contraseña', () => {
    expect(urlRecorrido('https://user:pass@my.matterport.com/show/?m=abc')).toBeNull();
  });

  it('rechaza lo vacío y lo que no es una URL', () => {
    for (const url of [null, undefined, '', '   ', 'my.matterport.com/show', 'no es una url']) {
      expect(urlRecorrido(url)).withContext(String(url)).toBeNull();
    }
  });
});

describe('SafeTourUrlPipe', () => {
  let pipe: SafeTourUrlPipe;
  let sanitizer: DomSanitizer;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [SafeTourUrlPipe] });
    pipe = TestBed.inject(SafeTourUrlPipe);
    sanitizer = TestBed.inject(DomSanitizer);
  });

  it('marca como segura una URL permitida', () => {
    const espia = spyOn(sanitizer, 'bypassSecurityTrustResourceUrl').and.callThrough();
    expect(pipe.transform('https://my.matterport.com/show/?m=abc')).not.toBeNull();
    expect(espia).toHaveBeenCalledOnceWith('https://my.matterport.com/show/?m=abc');
  });

  it('no deja pasar una URL javascript: con un host permitido', () => {
    const espia = spyOn(sanitizer, 'bypassSecurityTrustResourceUrl');
    expect(pipe.transform('javascript://matterport.com/%0aalert(1)')).toBeNull();
    expect(espia).not.toHaveBeenCalled();
  });
});
