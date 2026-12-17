import {
  Injectable,
  OnDestroy,
  computed,
  inject,
  signal
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';

import { AbjadCalculatorPort } from '../../../core/ports/abjad-calculator.port';
import {
  AbjadSystem,
  CalculationResult
} from '../../../core/models/calculation.models';
import { ArabicInputValidator } from './arabic-input-validator.service';

@Injectable()
export class AbjadCalculatorFacade implements OnDestroy {
  private readonly calculator = inject(AbjadCalculatorPort);
  private readonly inputValidator = inject(ArabicInputValidator);
  private pendingRequest?: Subscription;

  readonly text = signal('');
  readonly system = signal<AbjadSystem>('maghrebin');
  readonly result = signal<CalculationResult | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly inputWarning = signal('');
  readonly hasCalculated = signal(false);

  readonly canCalculate = computed(() =>
    this.text().trim().length > 0 && !this.loading()
  );

  /** Retourne la valeur filtrée pour synchroniser le champ natif Ionic. */
  setText(rawValue: string): string {
    const { value, removedInvalidCharacters } =
      this.inputValidator.sanitize(rawValue);

    this.inputWarning.set(
      removedInvalidCharacters
        ? 'Seuls les caractères arabes sont autorisés.'
        : ''
    );

    if (value !== this.text()) {
      this.pendingRequest?.unsubscribe();
      this.text.set(value);
      this.resetCalculation();
    }

    return value;
  }

  clearText(): void {
    this.inputWarning.set('');
    this.setText('');
  }

  insertCharacter(character: string): void {
    this.setText(this.text() + character);
  }

  insertSpace(): void {
    this.insertCharacter(' ');
  }

  deleteCharacter(): void {
    const characters = Array.from(this.text());
    if (characters.length === 0) return;
    characters.pop();
    this.setText(characters.join(''));
  }

  selectSystem(system: AbjadSystem): void {
    if (this.system() === system) return;

    this.pendingRequest?.unsubscribe();
    this.system.set(system);
    this.result.set(null);
    this.error.set('');
    this.loading.set(false);

    // Après le premier calcul, tout changement d'alphabet recalcule.
    if (this.hasCalculated() && this.text().trim()) {
      this.calculate();
    }
  }

  calculate(): void {
    const input = this.text().trim();
    if (!input) return;

    // Annule l'ancienne requête pour éviter les résultats obsolètes.
    this.pendingRequest?.unsubscribe();

    this.hasCalculated.set(true);
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);

    this.pendingRequest = this.calculator.calculate({
      text: input,
      system: this.system(),
      mode: 'standard'
    }).subscribe({
      next: (response) => {
        this.result.set(response);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.error.set(
          error.status === 0
            ? 'Impossible de contacter le serveur.'
            : `Le calcul a échoué (HTTP ${error.status}).`
        );
        this.loading.set(false);
      }
    });
  }

  resume(text: string, system: AbjadSystem): void {
    this.pendingRequest?.unsubscribe();
    this.setText(text);
    this.system.set(system);
    this.resetCalculation();
    this.calculate();
  }

  ngOnDestroy(): void {
    this.pendingRequest?.unsubscribe();
  }

  private resetCalculation(): void {
    this.result.set(null);
    this.error.set('');
    this.loading.set(false);
    this.hasCalculated.set(false);
  }
}
