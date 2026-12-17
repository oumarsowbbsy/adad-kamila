import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  CalculateAbjadRequest,
  CalculationResult
} from '../models/calculation.models';

@Injectable({
  providedIn: 'root'
})
export class AbjadApiService {

  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/calculate';

  calculate(request: CalculateAbjadRequest): Observable<CalculationResult> {
    return this.http.post<CalculationResult>(this.baseUrl, request);
  }
}
