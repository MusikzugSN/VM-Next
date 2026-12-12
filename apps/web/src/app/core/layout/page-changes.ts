import { NavigationEnd, type Router } from '@angular/router';
import { distinctUntilChanged, filter, map, skip, type Observable } from 'rxjs';

export function pageChanges(router: Router): Observable<string> {
  return router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
    distinctUntilChanged(),
    skip(1),
  );
}
