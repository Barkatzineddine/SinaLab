    const divs = document.querySelectorAll(".recbox");
    const optionMenu = document.querySelectorAll(".select-menu");
    const optionMenu2 = document.querySelectorAll(".select-menu-2");
    const selectBtn = document.querySelectorAll(".select-btn");
    const selectBtn2 = document.querySelectorAll(".select-btn-2");
    const options = document.querySelectorAll(".option");
    const sBtn_text = document.querySelectorAll(".sBtn-text");
   
 for(let option1 of optionMenu){
    
    option1.querySelector(".select-btn").addEventListener("click",(e)=>{

        option1.classList.toggle("active")

    })
     
} 

 for(let option2 of optionMenu2) {
    option2.querySelector(".select-btn-2").addEventListener("click",(e)=>{

option2.classList.toggle("active")

})
 }



