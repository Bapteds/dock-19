const c=(gc,t,m,b)=>({garde_corps:gc,...(t&&{tireur:t}),...(m&&{mitrailleur:m}),...(b&&{[b]:1})});
console.log(JSON.stringify({
terrasses_prise_cytises:{reinforcement:{cogneur:2,docker:1},reinforcementWaves:1},
fonderies_prise_forges:{reinforcement:{cogneur:2,docker:1}},
affaires_prise_tresor:{watch:c(4,0,1),reinforcement:c(3,0,1)},
rue_gare:{watch:{frappe:1,cogneur:1,mitrailleur:1}},
rue_casino:{reinforcement:{soldat:2}},
rue_conteneurs:{watch:{docker:3,docker_pompe:2}},
vieille_prise_poterne:{watch:c(5,2,2),gang:c(6,3,5,'doyen'),reinforcement:c(3,0,1)},
affaires_prise_change:{watch:c(3,0,2)},
vieille_prise_tisserands:{watch:c(4,1,3)},
rue_moulin:{watch:{frappe:1,cogneur:1}},
boulevard_lumiere:{watch:{soldat:3},reinforcement:{soldat:2}},
}));
