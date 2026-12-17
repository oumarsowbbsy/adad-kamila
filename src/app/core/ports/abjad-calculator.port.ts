import { Observable } from 'rxjs';
import {
  CalculateAbjadRequest,
  CalculationResult
} from '../models/calculation.models';

/** Contrat indépendant du transport HTTP. */
export abstract class AbjadCalculatorPort {
  abstract calculate(request: CalculateAbjadRequest): Observable<CalculationResult>;
}
