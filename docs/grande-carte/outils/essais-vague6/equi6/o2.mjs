import {S,add,c,q} from './ov.mjs';
add('cedres_prise_ifs',q(3,0,1),q(5,1,3),q(3),2,0);
add('cedres_prise_avenue',q(3,1,2),q(6,2,5),q(3,0,1),2,1);
add('cedres_prise_manoir',q(3,0,2),q(6,2,5,'capo'),q(2,0,2),2,3);
add('vieille_prise_tisserands',c(4,0,3),c(7,1,5),c(3,0,1),2,4);
add('vieille_prise_chapelle',c(4,1,2),c(7,3,5),c(4,0,1),2,3);
add('vieille_prise_poterne',c(4,1,2),c(8,2,5,'doyen'),c(4,0,1),2,4);
console.log(JSON.stringify(S));
