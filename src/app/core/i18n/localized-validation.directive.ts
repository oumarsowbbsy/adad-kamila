import {Directive, ElementRef, HostListener, effect, inject} from '@angular/core';
import {LanguageService} from '../services/language.service';

@Directive({selector: 'input[appLocalizedValidation], textarea[appLocalizedValidation], select[appLocalizedValidation]', standalone: true})
export class LocalizedValidationDirective {
  private readonly element = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>>(ElementRef);
  private readonly i18n = inject(LanguageService);
  constructor() { effect(() => { this.i18n.language(); this.update(); }); }
  @HostListener('input') @HostListener('change') @HostListener('invalid')
  update(): void {
    const field = this.element.nativeElement;
    field.setCustomValidity('');
    const validity = field.validity;
    let message = '';
    if (validity.valueMissing) message = this.i18n.t('Veuillez renseigner ce champ.');
    else if (validity.badInput || validity.typeMismatch) message = this.i18n.t('Veuillez saisir une valeur valide.');
    else if (validity.rangeUnderflow) message = this.i18n.t('La valeur minimale est {0}.', [field.getAttribute('min')]);
    else if (validity.rangeOverflow) message = this.i18n.t('La valeur maximale est {0}.', [field.getAttribute('max')]);
    else if (validity.tooShort) message = this.i18n.t('Saisissez au moins {0} caractères.', [field.getAttribute('minlength')]);
    else if (validity.tooLong) message = this.i18n.t('Saisissez au maximum {0} caractères.', [field.getAttribute('maxlength')]);
    else if (validity.stepMismatch) message = this.i18n.t('Saisissez un nombre entier positif.');
    field.setCustomValidity(message);
  }
}
